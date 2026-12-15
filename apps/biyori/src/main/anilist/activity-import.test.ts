import { describe, expect, test } from "bun:test";
import { migratedTestDb } from "../db/test-db";
import { type ActivityItem, type ActivityPage, importAniListActivity, MAX_PAGE, parseProgress, readImportCursor, requestFullHistory } from "./activity-import";

const ACCOUNT = "anilist:1";
const item = (id: number, createdAt: number, progress: string, status = "watched episode", mediaId = 10): ActivityItem => ({
	id,
	status,
	progress,
	createdAt,
	media: { id: mediaId, title: "Bleach" },
});

/** Fake AniList: newest first, 2 per page, honours createdAt_greater / createdAt_lesser like the API. */
function fakeApi(all: ActivityItem[]) {
	const calls: Array<{ page: number; createdAtGreater?: number; createdAtLesser?: number }> = [];
	const fetchPage = async (args: { page: number; createdAtGreater?: number; createdAtLesser?: number }): Promise<ActivityPage> => {
		calls.push(args);
		const hits = all
			.filter(
				(row) => (args.createdAtGreater === undefined || row.createdAt > args.createdAtGreater) && (args.createdAtLesser === undefined || row.createdAt < args.createdAtLesser),
			)
			.toSorted((a, b) => b.id - a.id);
		const items = hits.slice((args.page - 1) * 2, args.page * 2);
		return { items, rawCount: items.length, hasNextPage: args.page * 2 < hits.length };
	};
	return { fetchPage, calls };
}

/** Runs as if the user opted into the full history (unless a cursor exists already). */
const run = (db: ReturnType<typeof migratedTestDb>["db"], fetchPage: ReturnType<typeof fakeApi>["fetchPage"], extra: Partial<Parameters<typeof importAniListActivity>[0]> = {}) => {
	if (!readImportCursor(db, ACCOUNT)) {
		requestFullHistory(db, ACCOUNT, 0);
	}
	return importAniListActivity({ db, account: ACCOUNT, mergeMinutes: 0, fetchPage, waitTurn: async () => undefined, ...extra });
};

describe("anilist activity import", () => {
	test("walks past AniList's page depth limit by restarting below the oldest item", async () => {
		const { db } = migratedTestDb();
		const count = MAX_PAGE * 2 + 15;
		const all = Array.from({ length: count }, (_, index) => item(index + 1, 1_000_000 + index * 60, "1", "watched episode", index + 1));
		const api = fakeApi(all);
		const deep = async (args: Parameters<typeof api.fetchPage>[0]) => {
			if (args.page > MAX_PAGE) {
				throw new Error("Page depth exceeds maximum allowed for API requests (5000 entries)");
			}
			return api.fetchPage(args);
		};
		expect((await run(db, deep)).imported).toBe(count);
		expect(readImportCursor(db, ACCOUNT)?.fullDone).toBe(true);
	});

	test("without the full-history choice only the last week is imported", async () => {
		const { db } = migratedTestDb();
		const now = Math.floor(Date.now() / 1000);
		const api = fakeApi([item(1, now - 30 * 86_400, "1"), item(2, now - 3 * 86_400, "2")]);
		const result = await importAniListActivity({ db, account: ACCOUNT, mergeMinutes: 0, fetchPage: api.fetchPage, waitTurn: async () => undefined });
		expect(result.imported).toBe(1);
		expect(readImportCursor(db, ACCOUNT)?.scope).toBe("recent");
	});

	test("opting in later walks back over everything", async () => {
		const { db } = migratedTestDb();
		const now = Math.floor(Date.now() / 1000);
		const api = fakeApi([item(1, now - 30 * 86_400, "1"), item(2, now - 3 * 86_400, "2")]);
		const options = { db, account: ACCOUNT, mergeMinutes: 0, fetchPage: api.fetchPage, waitTurn: async () => undefined };
		await importAniListActivity(options);
		requestFullHistory(db, ACCOUNT);
		expect((await importAniListActivity(options)).imported).toBe(1);
		expect(readImportCursor(db, ACCOUNT)).toMatchObject({ fullDone: true, scope: "full" });
	});

	test("a stop while a page loads leaves the cursor to the newer run", async () => {
		const { db } = migratedTestDb();
		const now = Math.floor(Date.now() / 1000);
		const api = fakeApi([item(1, now - 3 * 86_400, "1")]);
		const stop = new AbortController();
		const result = await importAniListActivity({
			db,
			account: ACCOUNT,
			mergeMinutes: 0,
			waitTurn: async () => undefined,
			signal: stop.signal,
			fetchPage: async (args) => {
				const page = await api.fetchPage(args);
				// the user opts into the full history while this request is in flight
				stop.abort();
				requestFullHistory(db, ACCOUNT);
				return page;
			},
		});
		expect(result.imported).toBe(0);
		expect(readImportCursor(db, ACCOUNT)).toMatchObject({ fullDone: false, scope: "full" });
	});

	test("progress ranges expand, junk is ignored", () => {
		expect(parseProgress("5")).toEqual([5]);
		expect(parseProgress("1 - 3")).toEqual([1, 2, 3]);
		expect(parseProgress(null)).toEqual([]);
		expect(parseProgress("1 - 99999")).toEqual([]);
	});

	test("writes episodes as own history, never queues them, and a rerun adds nothing", async () => {
		const { sqlite, db } = migratedTestDb();
		const api = fakeApi([item(1, 1_000_000, "1 - 3"), item(2, 1_100_000, "4"), item(3, 1_200_000, "", "completed")]);
		expect((await run(db, api.fetchPage)).imported).toBe(4);
		const rows = sqlite.query("select id, episode, account, advanced, kind, last_modified as at from history order by episode").all() as Array<Record<string, unknown>>;
		expect(rows.map((row) => row.episode)).toEqual([1, 2, 3, 4]);
		expect(rows.every((row) => row.account === ACCOUNT && row.advanced === 1 && row.kind === "history")).toBe(true);
		expect(rows[3]?.at).toBe("1970-01-13 17:33");
		// the critical one: nothing imported may ever be sent back to AniList
		expect(sqlite.query("select count(*) as n from sync_queue").get()).toEqual({ n: 0 });
		expect((await run(db, api.fetchPage)).imported).toBe(0);
		expect(readImportCursor(db, ACCOUNT)?.fullDone).toBe(true);
	});

	test("skips episodes the tracker already logged within a day", async () => {
		const { sqlite, db } = migratedTestDb();
		sqlite.run(
			"insert into history (id, anime_id, title, episode, last_modified, kind, advanced, account) values ('local', 10, 'Bleach', 2, '1970-01-12 13:00', 'history', 1, ?)",
			[ACCOUNT],
		);
		const api = fakeApi([item(1, 1_000_000, "1 - 3")]);
		expect((await run(db, api.fetchPage)).imported).toBe(2);
	});

	test("an interrupted full pass resumes below where it stopped", async () => {
		const { db } = migratedTestDb();
		const api = fakeApi([item(1, 100, "1"), item(2, 200, "2"), item(3, 300, "3"), item(4, 400, "4"), item(5, 500, "5")]);
		const controller = new AbortController();
		let pages = 0;
		await run(db, api.fetchPage, {
			signal: controller.signal,
			waitTurn: async () => {
				pages += 1;
				if (pages === 2) {
					controller.abort();
				}
			},
		});
		expect(readImportCursor(db, ACCOUNT)).toEqual({ newestCreatedAt: 500, resumeBefore: 401, fullDone: false, scope: "full" });
		api.calls.length = 0;
		const rest = await run(db, api.fetchPage);
		expect(api.calls[0]?.createdAtLesser).toBe(401);
		expect(rest.imported).toBe(3);
	});

	test("a page whose rows were all unreadable does not end the full pass", async () => {
		const { db } = migratedTestDb();
		const pages: ActivityPage[] = [
			{ items: [], rawCount: 2, hasNextPage: true },
			{ items: [item(1, 100, "1")], rawCount: 1, hasNextPage: false },
		];
		const result = await run(db, async ({ page }) => pages[page - 1] ?? { items: [], rawCount: 0, hasNextPage: false });
		expect(result.imported).toBe(1);
		expect(readImportCursor(db, ACCOUNT)?.fullDone).toBe(true);
	});

	test("later runs look back one merge window for episodes merged into older activity", async () => {
		const { db } = migratedTestDb();
		const all = [item(1, 10_000, "1 - 2")];
		const api = fakeApi(all);
		await run(db, api.fetchPage);
		// AniList merged ep 3-4 into activity 1, keeping its old time
		all[0] = item(1, 10_000, "1 - 4");
		api.calls.length = 0;
		const next = await run(db, api.fetchPage, { mergeMinutes: 60 });
		expect(api.calls[0]?.createdAtGreater).toBe(10_000 - 3600);
		expect(next.imported).toBe(2);
	});
});

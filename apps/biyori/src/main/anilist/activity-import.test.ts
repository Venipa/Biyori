import { describe, expect, test } from "bun:test";
import { groupHistory } from "../../lib/history-timeline";
import { parseHistoryChanges } from "../../lib/schemas/history-changes";
import { migratedTestDb } from "../db/test-db";
import { type ActivityItem, type ActivityPage, importAniListActivity, MAX_PAGE, parseProgress, readImportCursor, requestFullHistory } from "./activity-import";

const ACCOUNT = "anilist:1";
const item = (id: number, createdAt: number, progress: string, status = "watched episode", mediaId = 10, episodes: number | null = null): ActivityItem => ({
	id,
	status,
	progress,
	createdAt,
	media: { id: mediaId, title: "Bleach", episodes },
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

	test("a completed activity logs the finale (or a movie) as the last episode", async () => {
		const { sqlite, db } = migratedTestDb();
		const api = fakeApi([item(1, 1_000_000, "", "completed", 10, 12), item(2, 1_000_100, "", "completed", 20, 1), item(3, 1_000_200, "", "completed", 30, null)]);
		expect((await run(db, api.fetchPage)).imported).toBe(2);
		const rows = sqlite.query("select anime_id as anime, episode, advanced, changes from history order by anime_id").all();
		// advanced 0: a backdated Completed must not count as a watch in stats or the recap
		expect(rows).toEqual([
			{ anime: 10, episode: 12, advanced: 0, changes: '{"episode":12,"status":"Completed"}' },
			{ anime: 20, episode: 1, advanced: 0, changes: '{"episode":1,"status":"Completed"}' },
		]);
	});

	test("a second completed for the same finale within a day is not doubled", async () => {
		const { db } = migratedTestDb();
		const api = fakeApi([item(1, 1_000_000, "11", "watched episode", 10, 12), item(2, 1_000_000 + 3600, "", "completed", 10, 12)]);
		expect((await run(db, api.fetchPage)).imported).toBe(2);
		const again = fakeApi([item(3, 1_000_000 + 7200, "", "completed", 10, 12)]);
		expect((await run(db, again.fetchPage)).imported).toBe(0);
	});

	test("a completed soon after the episode before counts, and fills the episodes a jump skipped", async () => {
		const { sqlite, db } = migratedTestDb();
		const day = 86_400;
		const api = fakeApi([
			// weekly finale: ep 11, a week later completed (12)
			item(1, 1_000_000, "11", "watched episode", 10, 12),
			item(2, 1_000_000 + 7 * day, "", "completed", 10, 12),
			// jump: ep 4, then progress straight to completed (12)
			item(3, 1_000_000, "4", "watched episode", 20, 12),
			item(4, 1_000_000 + 5 * day, "", "completed", 20, 12),
			// backfill / late catch-up: the episode before is over the window ago
			item(5, 1_000_000, "11", "watched episode", 30, 12),
			item(6, 1_000_000 + 30 * day, "", "completed", 30, 12),
		]);
		await run(db, api.fetchPage);
		const counted = (anime: number) =>
			(sqlite.query("select episode from history where anime_id = ? and advanced = 1 order by episode").all(anime) as Array<{ episode: number }>).map((row) => row.episode);
		expect(counted(10)).toEqual([11, 12]);
		expect(counted(20)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
		expect(counted(30)).toEqual([11]);
		// a second run changes nothing
		await run(db, api.fetchPage);
		expect(counted(20)).toHaveLength(9);
	});

	test("a completed whose finale the tracker logged days before is not counted twice", async () => {
		const { sqlite, db } = migratedTestDb();
		sqlite.run(
			"insert into history (id, anime_id, title, episode, last_modified, kind, advanced, account) values ('local', 10, 'Bleach', 12, '1970-01-09 00:00', 'history', 1, ?)",
			[ACCOUNT],
		);
		const api = fakeApi([item(1, 1_000_000, "", "completed", 10, 12)]);
		await run(db, api.fetchPage);
		expect(sqlite.query("select count(*) as n from history where advanced = 1").get()).toEqual({ n: 1 });
	});

	test("rewatches are listed as rewatches and never counted, a finished rewatch included", async () => {
		const { sqlite, db } = migratedTestDb();
		const api = fakeApi([item(1, 1_000_000, "1 - 2", "rewatched episode"), item(2, 1_000_100, "12", "rewatched")]);
		expect((await run(db, api.fetchPage)).imported).toBe(3);
		const rows = sqlite.query("select episode, advanced, changes from history order by episode").all();
		expect(rows).toEqual([
			{ episode: 1, advanced: 0, changes: '{"episode":1,"rewatch":true}' },
			{ episode: 2, advanced: 0, changes: '{"episode":2,"rewatch":true}' },
			{ episode: 12, advanced: 0, changes: '{"episode":12,"status":"Completed","rewatch":true}' },
		]);
	});

	test("imported rewatch and finale rows read as episodes in the History view: one range row each", async () => {
		const { sqlite, db } = migratedTestDb();
		const api = fakeApi([item(1, 1_000_000, "1 - 3", "rewatched episode", 10), item(2, 1_000_000, "", "completed", 20, 12)]);
		await run(db, api.fetchPage);
		const entries = (
			sqlite.query("select id, anime_id, title, episode, last_modified, changes from history order by last_modified desc, id desc").all() as Array<Record<string, never>>
		).map((row) => ({
			id: row.id,
			animeId: row.anime_id,
			title: row.title,
			episode: row.episode,
			lastModified: row.last_modified,
			changes: parseHistoryChanges(row.changes),
			coverUrl: "",
		}));
		const rows = groupHistory(entries).flatMap((day) => day.rows);
		expect(rows.map((row) => ({ anime: row.animeId, episodes: row.episodes, rewatch: row.changes.rewatch, status: row.changes.status }))).toEqual([
			{ anime: 20, episodes: { from: 12, to: 12, count: 1 }, rewatch: undefined, status: "Completed" },
			{ anime: 10, episodes: { from: 1, to: 3, count: 3 }, rewatch: true, status: undefined },
		]);
	});

	test("a rewatch range ending on the last episode is a finished rewatch, and never counted as a finale", async () => {
		const { sqlite, db } = migratedTestDb();
		const api = fakeApi([item(1, 1_000_000, "10", "watched episode", 10, 12), item(2, 1_000_000 + 86_400, "11 - 12", "rewatched episode", 10, 12)]);
		await run(db, api.fetchPage);
		expect(sqlite.query("select episode, advanced, changes from history where id like 'anilist-activity:2:%' order by episode").all()).toEqual([
			{ episode: 11, advanced: 0, changes: '{"episode":11,"rewatch":true}' },
			{ episode: 12, advanced: 0, changes: '{"episode":12,"status":"Completed","rewatch":true}' },
		]);
	});

	test("an imported repeat of a counted episode is listed but not counted again, in any walk order", async () => {
		const { sqlite, db } = migratedTestDb();
		const day = 86_400;
		// AniList logged ep 10 twice (a progress fix); the full pass sees the newer one first
		const api = fakeApi([item(1, 1_000_000, "10"), item(2, 1_000_000 + 4 * day, "10"), item(3, 1_000_000 + 5 * day, "11")]);
		expect((await run(db, api.fetchPage)).imported).toBe(3);
		expect(sqlite.query("select id from history where advanced = 1 order by id").all()).toEqual([{ id: "anilist-activity:1:10" }, { id: "anilist-activity:3:11" }]);
	});

	test("a re-import turns old rewatch rows, once counted as watches, into rewatches", async () => {
		const { sqlite, db } = migratedTestDb();
		sqlite.run(
			"insert into history (id, anime_id, title, episode, last_modified, kind, advanced, changes, account) values ('anilist-activity:1:5', 10, 'Bleach', 5, '1970-01-12 13:46', 'history', 1, '{}', ?)",
			[ACCOUNT],
		);
		const api = fakeApi([item(1, 1_000_000, "5", "rewatched episode")]);
		expect((await run(db, api.fetchPage)).imported).toBe(1);
		expect(sqlite.query("select advanced, changes from history").all()).toEqual([{ advanced: 0, changes: '{"episode":5,"rewatch":true}' }]);
		requestFullHistory(db, ACCOUNT);
		expect((await run(db, api.fetchPage)).imported).toBe(0);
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

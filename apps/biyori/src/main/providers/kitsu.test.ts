import { describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ shell: { openExternal: () => Promise.resolve() } }));
mock.module("../stores", () => ({ accountKey: () => "", credentialsStore: { get: () => undefined, set: () => undefined } }));
mock.module("../settings", () => ({ loadAppSettings: () => ({ titleLanguage: "Romaji" }) }));
const { KitsuApiError } = await import("../kitsu/client");
const calls: { path: string; method?: string; body?: unknown }[] = [];
let replies: (() => unknown)[] = [];
mock.module("../kitsu/client", () => ({
	KitsuApiError,
	kitsuRequest: (options: { path: string; method?: string; body?: unknown }) => {
		calls.push({ path: options.path, method: options.method, body: options.body });
		const reply = replies.shift();
		return reply ? Promise.resolve().then(reply) : Promise.resolve({ data: [] });
	},
}));
mock.module("../kitsu/store", () => ({
	readKitsuAuth: () => ({ userId: 9, accessToken: "t", refreshToken: "r", expiresAt: Date.now() + 60_000, username: "u", avatarUrl: "" }),
	withKitsuToken: (call: (token: string) => Promise<unknown>) => call("t"),
	writeKitsuAuth: () => undefined,
}));
const { kitsuProvider } = await import("./kitsu");
const { migratedTestDb } = await import("../db/test-db");

const entryDoc = (id: string) => ({ data: { id, type: "libraryEntries", attributes: { status: "current", progress: 4, ratingTwenty: 17 } } });
const patch = { status: "Currently watching" as const, rewatching: false, progress: 4, score: 85, timesRewatched: 0, notes: "", dateStarted: null, dateCompleted: null };

describe("kitsu provider writes", () => {
	test("stale entry id: lookup finds nothing, so it creates the entry for the signed-in user", async () => {
		calls.length = 0;
		replies = [
			() => {
				throw new KitsuApiError("Kitsu 404: not found", 404);
			},
			() => ({ data: [] }),
			() => entryDoc("77"),
		];
		const row = await kitsuProvider.saveEntry(5, { score: 85 }, { ...patch, remoteEntryId: 11 });
		expect(calls.map((call) => call.method ?? "GET")).toEqual(["PATCH", "GET", "POST"]);
		expect(calls[0].path).toBe("/library-entries/11");
		expect(JSON.parse(JSON.stringify(calls[0].body))).toMatchObject({ data: { attributes: { ratingTwenty: 17 } } });
		expect(JSON.stringify(calls[0].body)).not.toContain("progress");
		expect(calls[1].path).toContain("filter[userId]=9&filter[animeId]=5");
		expect(calls[2].body).toMatchObject({
			data: {
				type: "libraryEntries",
				attributes: { ratingTwenty: 17, status: "current", progress: 4 },
				relationships: { anime: { data: { id: "5" } }, user: { data: { id: "9" } } },
			},
		});
		expect(row).toMatchObject({ remoteEntryId: 77, score: 85, episodesWatched: 4 });
	});

	test("create that is already taken patches the existing entry", async () => {
		calls.length = 0;
		replies = [
			() => ({ data: [] }),
			() => {
				throw new KitsuApiError("Kitsu 422: anime has already been taken", 422);
			},
			() => ({ data: [{ id: "88", type: "libraryEntries" }] }),
			() => entryDoc("88"),
		];
		const row = await kitsuProvider.saveEntry(5, { score: 85 }, { ...patch, remoteEntryId: null });
		expect(calls.map((call) => call.method ?? "GET")).toEqual(["GET", "POST", "GET", "PATCH"]);
		expect(calls[3].path).toBe("/library-entries/88");
		expect(JSON.stringify(calls[3].body)).not.toContain("progress");
		expect(row.remoteEntryId).toBe(88);
	});

	test("delete of an entry that is already gone succeeds", async () => {
		replies = [
			() => {
				throw new KitsuApiError("Kitsu 404: not found", 404);
			},
		];
		await expect(kitsuProvider.deleteEntry(5, 11)).resolves.toBeUndefined();
	});
});

describe("kitsu list import", () => {
	const entry = (animeId: number, progress: number) => ({
		id: `e${animeId}`,
		type: "libraryEntries",
		attributes: { status: "current", progress },
		relationships: { anime: { data: { type: "anime", id: String(animeId) } } },
	});
	const show = (animeId: number) => ({ id: String(animeId), type: "anime", attributes: { canonicalTitle: `Show ${animeId}` } });

	test("keeps skipped entries and edits queued mid-import, drops what the service no longer lists", async () => {
		const { sqlite, db } = migratedTestDb();
		for (const id of [1, 2, 3, 5]) {
			sqlite.run("insert into anime (id, title, type, episodes, average_score, season, airing_status) values (?, 'x', 'TV', 12, 0, '', '')", [id]);
			sqlite.run("insert into list_entry (anime_id, status, episodes_watched, last_updated) values (?, 'Currently watching', 9, '')", [id]);
		}
		replies = [
			// anime 2 is listed but missing from included (e.g. hidden by the NSFW filter)
			() => ({ data: [entry(1, 3), entry(2, 3)], included: [show(1)], links: { next: "/page-2" } }),
			() => {
				// the user watches anime 5 while page 1 is being written
				sqlite.run("insert into sync_queue values (5, 'update', '{}', '2026-12-13')");
				return { data: [entry(5, 1)], included: [show(5)] };
			},
		];
		await kitsuProvider.importList(db, {});
		const rows = sqlite.query("select anime_id as id, episodes_watched as ep from list_entry order by anime_id").all();
		expect(rows).toEqual([
			{ id: 1, ep: 3 },
			{ id: 2, ep: 9 },
			{ id: 5, ep: 9 },
		]);
	});
});

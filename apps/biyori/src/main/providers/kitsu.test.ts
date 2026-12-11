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
		const row = await kitsuProvider.saveEntry(5, { ...patch, remoteEntryId: 11 });
		expect(calls.map((call) => call.method ?? "GET")).toEqual(["PATCH", "GET", "POST"]);
		expect(calls[0].path).toBe("/library-entries/11");
		expect(calls[1].path).toContain("filter[userId]=9&filter[animeId]=5");
		expect(calls[2].body).toMatchObject({
			data: { type: "libraryEntries", attributes: { ratingTwenty: 17 }, relationships: { anime: { data: { id: "5" } }, user: { data: { id: "9" } } } },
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
		const row = await kitsuProvider.saveEntry(5, { ...patch, remoteEntryId: null });
		expect(calls.map((call) => call.method ?? "GET")).toEqual(["GET", "POST", "GET", "PATCH"]);
		expect(calls[3].path).toBe("/library-entries/88");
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

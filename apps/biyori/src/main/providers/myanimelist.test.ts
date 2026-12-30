import { describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ shell: { openExternal: () => Promise.resolve() } }));
mock.module("../stores", () => ({ accountKey: () => "", credentialsStore: { get: () => undefined, set: () => undefined } }));
mock.module("../settings", () => ({ loadAppSettings: () => ({ titleLanguage: "Romaji" }) }));
const { MalApiError } = await import("../mal/client");
const calls: { path: string; method?: string; form?: Record<string, string> }[] = [];
let replies: unknown[] = [];
mock.module("../mal/client", () => ({
	MalApiError,
	malRequest: ({ path, method, form }: { path: string; method?: string; form?: Record<string, string> }) => {
		calls.push({ path, method, form });
		return Promise.resolve(replies.shift());
	},
}));
mock.module("../mal/store", () => ({
	readMalAuth: () => undefined,
	withMalToken: (call: (token: string) => Promise<unknown>) => call("t"),
	writeMalAuth: () => undefined,
}));
const { myAnimeListProvider } = await import("./myanimelist");

const entry = {
	status: "Plan to watch" as const,
	rewatching: false,
	progress: 0,
	score: null,
	timesRewatched: 0,
	notes: "",
	dateStarted: null,
	dateCompleted: null,
	remoteEntryId: null,
};
const onService = { status: "watching", num_episodes_watched: 4, start_date: "2024-03-01" };

describe("myanimelist provider writes", () => {
	test("a score edit sends only the score", async () => {
		calls.length = 0;
		replies = [{ ...onService, score: 8 }];
		expect(await myAnimeListProvider.saveEntry(5, { score: 80 }, entry)).toMatchObject({ episodesWatched: 4, score: 80 });
		expect(calls).toEqual([{ path: "/anime/5/my_list_status", method: "PATCH", form: { score: "8" } }]);
	});

	test("a cleared date reads the entry and writes nothing", async () => {
		calls.length = 0;
		replies = [{ id: 5, my_list_status: onService }];
		expect(await myAnimeListProvider.saveEntry(5, { dateStarted: null }, entry)).toMatchObject({
			status: "Currently watching",
			episodesWatched: 4,
			dateStarted: "2024-03-01",
		});
		expect(calls.map((call) => call.method ?? "GET")).toEqual(["GET"]);
	});

	test("a cleared date on a title the list no longer has adds it back whole", async () => {
		calls.length = 0;
		replies = [{ id: 5 }, { status: "plan_to_watch" }];
		await myAnimeListProvider.saveEntry(5, { dateStarted: null }, entry);
		expect(calls.map((call) => call.method ?? "GET")).toEqual(["GET", "PATCH"]);
		expect(calls[1].form).toMatchObject({ status: "plan_to_watch", num_watched_episodes: "0" });
	});
});

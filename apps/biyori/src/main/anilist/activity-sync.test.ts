import { beforeEach, describe, expect, mock, test } from "bun:test";

const sleeps: number[] = [];
mock.module("node:timers/promises", () => ({
	setTimeout: async (ms: number) => {
		sleeps.push(ms);
	},
}));
mock.module("electron", () => ({ app: {}, shell: {} }));
let done: (body: string | undefined) => void = () => undefined;
mock.module("../activity", () => ({
	upsertActivity: () => undefined,
	completeActivity: (input: { body?: string }) => done(input.body),
}));
mock.module("../lib/app-paths", () => ({ activeService: () => "anilist" }));
mock.module("../track/history-account", () => ({ historyAccount: () => "anilist:1" }));
let queued = 0;
mock.module("../track/queue", () => ({ countQueued: async () => queued }));
let newTitlesFail = false;
mock.module("./new-titles", () => ({
	importNewTitles: async () => {
		if (newTitlesFail) {
			throw new Error("down");
		}
	},
}));
mock.module("./store", () => ({ readAnilistAuth: () => ({ accessToken: "t", userId: 1 }) }));

class FakeApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}
let disabled: Array<{ type: string; disabled: boolean }> = [];
let pageCalls = 0;
let rateLimitedOnce = false;
mock.module("./client", () => ({
	AnilistApiError: FakeApiError,
	anilistGraphql: async ({ query }: { query: string }) => {
		if (query.includes("Viewer")) {
			return { Viewer: { options: { activityMergeTime: 0, disabledListActivity: disabled } } };
		}
		pageCalls += 1;
		if (rateLimitedOnce) {
			rateLimitedOnce = false;
			throw new FakeApiError("Too Many Requests", 429);
		}
		return {
			Page: {
				pageInfo: { hasNextPage: false },
				activities: [{ id: 1, status: "watched episode", progress: "1", createdAt: 1_000_000, media: { id: 5, title: { romaji: "Bleach", english: null, native: null } } }],
			},
		};
	},
}));

const { getHistoryImportStatus, startHistoryImport } = await import("./activity-sync");
const { migratedTestDb } = await import("../db/test-db");

/** Starts one run and resolves with the body of its final activity row. */
function runOnce() {
	const { sqlite, db } = migratedTestDb();
	const finished = new Promise<string | undefined>((resolve) => {
		done = resolve;
	});
	startHistoryImport(db);
	return { sqlite, db, finished };
}

describe("anilist history import runner", () => {
	beforeEach(() => {
		sleeps.length = 0;
		queued = 0;
		disabled = [];
		pageCalls = 0;
		rateLimitedOnce = false;
		newTitlesFail = false;
	});

	test("a failing new-titles request does not stop the import", async () => {
		newTitlesFail = true;
		const { sqlite, db, finished } = runOnce();
		await finished;
		expect(getHistoryImportStatus(db).phase).toBe("idle");
		expect(sqlite.query("select count(*) as n from history").get()).toEqual({ n: 1 });
	});

	test("a rate-limited page waits a minute and is fetched again", async () => {
		rateLimitedOnce = true;
		const { sqlite, db, finished } = runOnce();
		await finished;
		expect(sleeps).toContain(60_000);
		// default start (last week): the 429 and its retry
		expect(pageCalls).toBe(2);
		expect(sqlite.query("select count(*) as n from history").get()).toEqual({ n: 1 });
		expect(getHistoryImportStatus(db).phase).toBe("idle");
	});

	test("a list update that never leaves the queue does not stall the import", async () => {
		queued = 1;
		const { sqlite, finished } = runOnce();
		await finished;
		// 60 s cap in 5 s polls before each of the 3 requests (viewer, new titles, page)
		expect(sleeps.filter((ms) => ms === 5_000).length).toBe(36);
		expect(sqlite.query("select count(*) as n from history").get()).toEqual({ n: 1 });
	});

	test("flags AniList settings that record no watch activity", async () => {
		disabled = [{ type: "CURRENT", disabled: true }];
		const { db, finished } = runOnce();
		await finished;
		expect(getHistoryImportStatus(db).activityDisabled).toBe(true);
	});
});

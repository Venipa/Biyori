import { describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {}, shell: {} }));
const active = { service: "kitsu", id: 7 };
mock.module("../stores", () => ({
	accountKey: (ref: { service: string; id: number }) => `${ref.service}:${ref.id}`,
	credentialsStore: { get: (key: string) => (key === "activeAccount" ? active : undefined) },
}));
mock.module("../activity", () => ({ clearActivity: () => undefined, completeActivity: () => undefined, upsertActivity: () => undefined }));
mock.module("../notice", () => ({ setAppNotice: () => undefined }));
mock.module("../share/webhook", () => ({ sendWebhookUpdate: () => undefined }));
mock.module("../lib/app-paths", () => ({ activeService: () => "kitsu" }));
const sent: number[] = [];
const refused = new Set<number>();
mock.module("../providers", () => ({
	activeProvider: () => ({
		isConnected: () => true,
		saveEntry: async (animeId: number, patch: { status: string; progress: number }) => {
			sent.push(animeId);
			if (refused.has(animeId)) {
				throw Object.assign(new Error("not found"), { status: 404 });
			}
			return { animeId, status: patch.status, episodesWatched: patch.progress, score: null, lastUpdated: "", private: 0 };
		},
	}),
}));
const { enqueueUpdate, flushQueue, rejectedByService } = await import("./queue");
const { migratedTestDb } = await import("../db/test-db");

function seeded() {
	const { sqlite, db } = migratedTestDb();
	for (const id of [1, 2]) {
		sqlite.run("insert into anime (id, title, type, episodes, average_score, season, airing_status) values (?, 'x', 'TV', 12, 0, '', '')", [id]);
		sqlite.run("insert into list_entry (anime_id, status, episodes_watched, last_updated) values (?, 'Currently watching', 1, '')", [id]);
	}
	return { sqlite, db };
}
const queued = (sqlite: ReturnType<typeof seeded>["sqlite"]) => sqlite.query("select anime_id as id from sync_queue order by anime_id").all();

describe("list update queue", () => {
	test("an edit records the account it belongs to", async () => {
		const { sqlite, db } = seeded();
		refused.add(1);
		await enqueueUpdate(db, { animeId: 1, title: "x", episode: 2, payload: { progress: 2 } });
		expect(sqlite.query("select value from app_setting where key = 'sync.queueOwner'").get()).toEqual({ value: "kitsu:7" });
		refused.clear();
	});

	test("a refused entry does not hold up the others, and is dropped after five refusals", async () => {
		const { sqlite, db } = seeded();
		sqlite.run("insert into sync_queue values (1, 'update', '{\"progress\":2}', '2026-12-01')");
		// an unreadable payload must not block the queue either
		sqlite.run("insert into sync_queue values (2, 'update', '{', '2026-12-02')");
		refused.add(1);
		sent.length = 0;
		await flushQueue(db);
		expect(sent).toEqual([1, 2]);
		expect(queued(sqlite)).toEqual([{ id: 1 }]);
		for (let i = 0; i < 4; i++) {
			await flushQueue(db);
		}
		expect(queued(sqlite)).toEqual([]);
		refused.clear();
	});

	test("only plain 4xx answers count as refusals", () => {
		expect(rejectedByService({ status: 404 })).toBe(true);
		expect(rejectedByService({ status: 422 })).toBe(true);
		for (const status of [401, 403, 429, 500]) {
			expect(rejectedByService({ status })).toBe(false);
		}
		expect(rejectedByService(new Error("offline"))).toBe(false);
	});
});

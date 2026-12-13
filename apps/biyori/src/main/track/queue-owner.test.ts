import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";

const creds: Record<string, unknown> = {};
mock.module("../stores", () => ({
	accountKey: (ref: { service: string; id: number }) => `${ref.service}:${ref.id}`,
	credentialsStore: { get: (key: string) => creds[key] },
}));
const { dropForeignQueue, markQueueOwner } = await import("./queue-owner");
const { deleteStaleListEntries } = await import("../anilist/sync");

function testDb() {
	const sqlite = new Database(":memory:");
	sqlite.run("create table app_setting (key text primary key, value text not null)");
	sqlite.run("create table list_entry (anime_id integer primary key)");
	sqlite.run("create table sync_queue (anime_id integer primary key, mode text not null, payload text not null, created_at text not null)");
	sqlite.run("insert into sync_queue values (5, 'update', '{}', '2026-12-11')");
	sqlite.run("create table history (id text primary key, kind text not null)");
	sqlite.run("insert into history values ('q', 'queued'), ('h', 'history')");
	// biome-ignore lint/suspicious/noExplicitAny: bun-sqlite drizzle stands in for the app's better-sqlite3 client
	return { sqlite, db: drizzle(sqlite) as any };
}
const queued = (sqlite: Database) => sqlite.query("select count(*) n from sync_queue").get() as { n: number };

describe("queue owner", () => {
	test("another account of the service drops the unsent edits", () => {
		const { sqlite, db } = testDb();
		markQueueOwner(db, "anilist:1");
		creds.activeAccount = { service: "anilist", id: 2 };
		dropForeignQueue(db);
		expect(queued(sqlite).n).toBe(0);
		expect(sqlite.query("select id from history").all()).toEqual([{ id: "h" }]);
	});

	test("the same account signing back in keeps them, and the mark is cleared", () => {
		const { sqlite, db } = testDb();
		markQueueOwner(db, "anilist:1");
		creds.activeAccount = { service: "anilist", id: 1 };
		dropForeignQueue(db);
		expect(queued(sqlite).n).toBe(1);
		expect(sqlite.query("select count(*) n from app_setting").get()).toEqual({ n: 0 });
	});

	test("still signed out keeps them and the mark", () => {
		const { sqlite, db } = testDb();
		markQueueOwner(db, "anilist:1");
		creds.activeAccount = null;
		dropForeignQueue(db);
		expect(queued(sqlite).n).toBe(1);
		expect(sqlite.query("select count(*) n from app_setting").get()).toEqual({ n: 1 });
	});
});

describe("deleteStaleListEntries", () => {
	test("keeps a queued title the service does not list yet", () => {
		const { sqlite, db } = testDb();
		sqlite.run("insert into list_entry values (1), (5), (9)");
		deleteStaleListEntries(db, [1]);
		expect(sqlite.query("select anime_id from list_entry order by anime_id").all()).toEqual([{ anime_id: 1 }, { anime_id: 5 }]);
		// an empty import keeps the list: a hiccup must not wipe it
		deleteStaleListEntries(db, []);
		expect(sqlite.query("select anime_id from list_entry order by anime_id").all()).toEqual([{ anime_id: 1 }, { anime_id: 5 }]);
	});
});

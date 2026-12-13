import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import { cachedBookBody } from "./book-cache";

const schema = z.object({ title: z.string() });
const HOUR = 60 * 60 * 1000;
const now = Date.parse("2026-12-13T12:00:00Z");

function testDb(cached?: { title: string; fetchedAt: number }) {
	const sqlite = new Database(":memory:");
	sqlite.run("create table relations_cache (id text primary key, body text not null, fetched_at text not null)");
	if (cached) {
		sqlite.run("insert into relations_cache values ('k', ?, ?)", [JSON.stringify({ title: cached.title }), new Date(cached.fetchedAt).toISOString()]);
	}
	// biome-ignore lint/suspicious/noExplicitAny: bun-sqlite drizzle stands in for the app's better-sqlite3 client
	return { sqlite, db: drizzle(sqlite) as any };
}
const offline = () => Promise.reject(new Error("offline"));

describe("cachedBookBody", () => {
	test("a fresh copy skips the network", async () => {
		const { db } = testDb({ title: "saved", fetchedAt: now - 60_000 });
		expect(await cachedBookBody(db, "k", schema, offline, now)).toEqual({ title: "saved" });
	});
	test("an old copy is refetched and replaced", async () => {
		const { db, sqlite } = testDb({ title: "saved", fetchedAt: now - 2 * HOUR });
		expect(await cachedBookBody(db, "k", schema, async () => ({ title: "new" }), now)).toEqual({ title: "new" });
		expect(sqlite.query("select body from relations_cache").get()).toEqual({ body: JSON.stringify({ title: "new" }) });
	});
	test("offline falls back to an old copy, and fails with none", async () => {
		expect(await cachedBookBody(testDb({ title: "saved", fetchedAt: now - 2 * HOUR }).db, "k", schema, offline, now)).toEqual({ title: "saved" });
		await expect(cachedBookBody(testDb().db, "k", schema, offline, now)).rejects.toThrow("offline");
	});
	test("a reply in the wrong shape is not cached", async () => {
		const { db, sqlite } = testDb();
		await expect(cachedBookBody(db, "k", schema, async () => ({ name: "x" }), now)).rejects.toThrow();
		expect(sqlite.query("select count(*) n from relations_cache").get()).toEqual({ n: 0 });
	});
});

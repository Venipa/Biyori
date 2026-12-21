import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";

mock.module("../http-stats", () => ({ trackedFetch: fetch }));
mock.module("../lib/app-paths", () => ({ appCacheDir: () => "" }));
mock.module("../providers", () => ({ activeProvider: () => ({}) }));
const { pruneMediaCache, resolveMediaImage } = await import("./cache");

test("prunes only old rows of titles that are not on the list", async () => {
	const sqlite = new Database(":memory:");
	sqlite.run("create table list_entry (anime_id integer primary key)");
	sqlite.run("create table media_cache (id text primary key, kind text, anime_id integer, source_url text, mime text, file_name text, fetched_at text)");
	sqlite.run("insert into list_entry values (1)");
	const old = "2020-01-01T00:00:00.000Z";
	const fresh = new Date().toISOString();
	for (const [id, anime, at] of [
		["a", 1, old],
		["b", 2, old],
		["c", 3, fresh],
	] as const) {
		sqlite.run("insert into media_cache values (?, 'cover', ?, '', 'image/png', ?, ?)", [id, anime, id, at]);
	}
	const dir = mkdtempSync(join(tmpdir(), "prune-"));
	for (const f of ["a", "b", "c"]) writeFileSync(join(dir, f), "x");
	// biome-ignore lint/suspicious/noExplicitAny: bun-sqlite drizzle stands in for the app's client
	expect(await pruneMediaCache(drizzle(sqlite) as any, dir)).toBe(1);
	expect(existsSync(join(dir, "b"))).toBe(false);
	expect(existsSync(join(dir, "a")) && existsSync(join(dir, "c"))).toBe(true);
});

test("an account picture never takes the art of the title with the same id", async () => {
	const sqlite = new Database(":memory:");
	sqlite.run("create table anime (id integer primary key, cover_url text, banner_url text)");
	sqlite.run("create table media_cache (id text primary key, kind text, anime_id integer, source_url text, mime text, file_name text, fetched_at text)");
	sqlite.run("insert into anime values (1, 'https://example.com/cover.jpg', 'https://example.com/banner.jpg')");
	// biome-ignore lint/suspicious/noExplicitAny: bun-sqlite drizzle stands in for the app's client
	const db = drizzle(sqlite) as any;
	await expect(resolveMediaImage(db, { animeId: 1, kind: "avatar" })).rejects.toThrow("No avatar URL");
	await expect(resolveMediaImage(db, { animeId: 1, kind: "profile-banner" })).rejects.toThrow("No profile-banner URL");
	await expect(resolveMediaImage(db, { animeId: 1, kind: "cover" })).rejects.toThrow("Prohibited cover URL");
});

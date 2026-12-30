import { Database } from "bun:sqlite";
import { afterEach, expect, mock, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

mock.module("electron", () => ({ app: {}, shell: {} }));
mock.module("../stores", () => ({ accountKey: () => "", credentialsStore: { get: () => undefined, set: () => undefined } }));
mock.module("../settings", () => ({ loadAppSettings: () => ({ titleLanguage: "Romaji" }) }));
const { syncAniListList, upsertAnimeFromMedia } = await import("./sync");
const { migratedTestDb } = await import("../db/test-db");

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const media = { id: 143103, title: { romaji: "Shiguang Dailiren" } };

test("a title stored before countries were gets one on the next full list sync or page refresh", async () => {
	const { sqlite, db } = migratedTestDb();
	const country = () => sqlite.query("select country from anime where id = ?").values(media.id)[0]?.[0];
	await upsertAnimeFromMedia(db, media);
	expect(country()).toBeNull();

	const entry = { id: 1, mediaId: media.id, status: "CURRENT", progress: 3, media: { ...media, countryOfOrigin: "CN" } };
	const body = { data: { MediaListCollection: { lists: [{ entries: [entry] }], hasNextChunk: false } } };
	globalThis.fetch = mock(() => Promise.resolve(Response.json(body))) as unknown as typeof fetch;
	await syncAniListList(db, { token: "t", userId: 1 });
	expect(country()).toBe("CN");

	await upsertAnimeFromMedia(db, { ...media, countryOfOrigin: "TW" });
	expect(country()).toBe("TW");
});

test("updating forgets the last list sync, so the next start does a full one instead of only fetching changes", () => {
	const folder = join(import.meta.dir, "../../../drizzle");
	const files = readdirSync(folder)
		.filter((name) => name.endsWith(".sql"))
		.sort();
	const at = files.indexOf("0011_anime_country.sql");
	const sqlite = new Database(":memory:");
	const run = (name: string) => sqlite.run(readFileSync(join(folder, name), "utf8"));
	files.slice(0, at).forEach(run);
	sqlite.run(`insert into app_setting (key, value) values ('anilist.listSyncedAt.1', '{}'), ('other', 'kept')`);
	run(files[at] ?? "");
	expect(sqlite.query("select key from app_setting").values()).toEqual([["other"]]);
});

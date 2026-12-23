import { afterEach, describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {}, shell: {} }));
mock.module("../stores", () => ({ accountKey: () => "", credentialsStore: { get: () => undefined, set: () => undefined } }));
mock.module("../settings", () => ({ loadAppSettings: () => ({ titleLanguage: "Romaji" }) }));
const { syncAniListList, upsertAnimeFromMedia } = await import("./sync");
const { migratedTestDb } = await import("../db/test-db");

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const media = { id: 180675, title: { romaji: "Apocalypse Hotel" } };

/** A title stored before MAL ids were, so its id is still empty. */
async function dbWithoutMalId() {
	const { sqlite, db } = migratedTestDb();
	await upsertAnimeFromMedia(db, media);
	const malId = () => sqlite.query("select mal_id from anime where id = ?").values(media.id)[0]?.[0];
	expect(malId()).toBeNull();
	return { db, malId };
}

describe("a stored title gets its MAL id", () => {
	test("when its page is refreshed", async () => {
		const { db, malId } = await dbWithoutMalId();
		await upsertAnimeFromMedia(db, { ...media, idMal: 59675 });
		expect(malId()).toBe(59675);
	});

	test("on a full list sync", async () => {
		const { db, malId } = await dbWithoutMalId();
		const entry = { id: 1, mediaId: media.id, status: "CURRENT", progress: 3, media: { ...media, idMal: 59675 } };
		const body = { data: { MediaListCollection: { lists: [{ entries: [entry] }], hasNextChunk: false } } };
		globalThis.fetch = mock(() => Promise.resolve(Response.json(body))) as unknown as typeof fetch;
		await syncAniListList(db, { token: "t", userId: 1 });
		expect(malId()).toBe(59675);
	});
});

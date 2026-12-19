import { afterEach, describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {}, shell: {} }));
let showAdult = false;
mock.module("../settings", () => ({ loadAppSettings: () => ({ showAdult, titleLanguage: "Romaji" }) }));

const { dismissActivity, getActivitySnapshot, resetActivityCenterForTests } = await import("../activity");
const { migratedTestDb } = await import("../db/test-db");
const { importNewTitles } = await import("./new-titles");

const nowS = Math.floor(Date.now() / 1000);
const note = (id: number, mediaId: number, over: { type?: string; ageS?: number; isAdult?: boolean } = {}) => ({
	id,
	createdAt: nowS - (over.ageS ?? 60),
	media: {
		id: mediaId,
		type: over.type ?? "ANIME",
		format: "MOVIE",
		season: "SPRING",
		seasonYear: 2027,
		isAdult: over.isAdult ?? false,
		genres: [],
		title: { romaji: `Title ${mediaId}`, english: null, native: null },
		coverImage: { extraLarge: `https://s4.anilist.co/${mediaId}.jpg`, large: null },
	},
});
const answer = (...notifications: unknown[]) => (async () => ({ Page: { notifications } })) as <T>(query: string) => Promise<T>;
const ids = () => getActivitySnapshot().items.map((row) => row.target?.animeId);

describe("anilist new titles", () => {
	afterEach(() => {
		showAdult = false;
		resetActivityCenterForTests();
	});

	test("shows each new anime once with AniList's time, without manga, adult or old ones", async () => {
		const { sqlite, db } = migratedTestDb();
		await importNewTitles(db, "anilist:1", answer(note(6, 10), note(5, 10), note(4, 11, { type: "MANGA" }), note(3, 12, { isAdult: true }), note(2, 13, { ageS: 8 * 86_400 })));
		expect(ids()).toEqual([10]);
		expect(getActivitySnapshot().items[0]?.createdAt).toBe(new Date((nowS - 60) * 1000).toISOString());
		expect(getActivitySnapshot().items[0]?.body).toEndWith("Movie · Spring 2027");
		expect(sqlite.query("select id, cover_url from anime").all()).toEqual([{ id: 10, cover_url: "https://s4.anilist.co/10.jpg" }]);
	});

	test("a dismissed title does not come back, a newer one does", async () => {
		const { db } = migratedTestDb();
		await importNewTitles(db, "anilist:1", answer(note(1, 10)));
		dismissActivity();
		await importNewTitles(db, "anilist:1", answer(note(2, 11), note(1, 10)));
		expect(ids()).toEqual([11]);
	});

	test("a second notification for a dismissed title does not bring it back", async () => {
		const { db } = migratedTestDb();
		await importNewTitles(db, "anilist:1", answer(note(1, 10)));
		dismissActivity();
		await importNewTitles(db, "anilist:1", answer(note(2, 10), note(1, 10)));
		expect(ids()).toEqual([]);
	});

	test("shows adult titles when the setting allows them", async () => {
		showAdult = true;
		const { db } = migratedTestDb();
		await importNewTitles(db, "anilist:1", answer(note(1, 10, { isAdult: true })));
		expect(ids()).toEqual([10]);
	});
});

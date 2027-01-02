import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { eq } from "drizzle-orm";
import type { FolderRule } from "../../lib/schemas/folder-rule";
import type { DatabaseClient } from "../db";
import { anime } from "../db/schema";

const root = mkdtempSync(join(tmpdir(), "library-files-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

type Hit = { path: string; animeId: number; episode: number; size: number; group: string; resolution: string };
const initial = {
	libraryFolders: [{ path: root, kind: "series" }],
	ignoredFolders: [] as Array<{ path: string }>,
	ignoredFilePatterns: "",
	folderRules: [] as FolderRule[],
	onboardingComplete: true,
	titleLanguage: "Romaji",
	fileSizeThreshold: 0,
};
let settings = initial;
let settingsReads = 0;
let scans: string[][] = [];
let hits: Hit[] = [];
mock.module("electron", () => ({ app: {}, shell: {} }));
mock.module("../activity", () => ({ clearActivity: () => undefined, completeActivity: () => undefined, pushNotice: () => undefined, upsertActivity: () => undefined }));
mock.module("../notice", () => ({ setAppNotice: () => undefined }));
// signed in to MyAnimeList, with an AniList database from before
let anilist: DatabaseClient | null = null;
mock.module("../providers", () => ({
	activeProvider: () => ({
		relationsColumn: 0,
		service: "myanimelist",
		ensureAnime: async (db: DatabaseClient, id: number) => {
			db.update(anime).set({ staleAt: "loaded" }).where(eq(anime.id, id)).run();
			return { id };
		},
	}),
}));
mock.module("../db", () => ({ openServiceDatabaseReadonly: (service: string) => (service === "anilist" ? anilist : null) }));
mock.module("../settings", () => ({
	loadAppSettings: () => {
		settingsReads += 1;
		return settings;
	},
	patchAppSettings: (patch: Partial<typeof initial>) => {
		settings = { ...settings, ...patch };
		return settings;
	},
}));
mock.module("./hana-client", () => ({
	hana: {
		setCandidates: async () => 0,
		// a name like "[Group] 09 - Vastness.mkv" gives no number on its own
		parse: async () => ({ episode: null, group: "", videoResolution: "" }),
		scan: async ({ roots }: { roots: string[] }) => {
			scans.push(roots);
			return { files: hits.length, hits, unmatched: [], scannedRoots: roots };
		},
	},
}));
const { activeFolderRules, assignFile, catchUpLibrary, clearFileMatch, scanAvailableEpisodes, scanLibrary, setFileIgnored, setLibraryKind } = await import("./library");
const { readFileMatches, saveFileMatches } = await import("./file-matches");
const { migratedTestDb } = await import("../db/test-db");

function seeded(animeCount: number) {
	const { sqlite, db } = migratedTestDb();
	// a fresh copy, so a scan does not download it
	sqlite.run("insert into relations_cache (id, body, fetched_at) values ('anime-relations', '', ?)", [new Date().toISOString()]);
	for (let id = 1; id <= animeCount; id += 1) {
		sqlite.run("insert into anime (id, title, type, episodes, average_score, season, airing_status) values (?, 'Show', 'TV', 12, 0, '', '')", [id]);
	}
	return { sqlite, db };
}

function videoFile(...parts: string[]): string {
	const path = join(root, ...parts);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, "");
	return path;
}

const hit = (path: string, animeId: number, episode: number): Hit => ({ path, animeId, episode, size: 1, group: "", resolution: "" });

beforeEach(() => {
	settings = initial;
	anilist = null;
	scans = [];
	hits = [];
});

test("a hand match keeps the episode the scan learned from the file's neighbours", async () => {
	const { db } = seeded(2);
	const path = videoFile("Learned", "[Group] 09 - Vastness.mkv");
	hits = [hit(path, 1, 9)];
	await scanLibrary(db);
	await assignFile(db, { path, animeId: 2 });
	expect(readFileMatches(db)).toEqual([{ path, animeId: 2, episode: 9 }]);
	// unless the user sets another one
	await assignFile(db, { path, animeId: 2, episode: 4 });
	expect(readFileMatches(db)).toEqual([{ path, animeId: 2, episode: 4 }]);
});

test("undoing a hand match or an ignored file rescans the folder, whose other files give the number", async () => {
	const { db } = seeded(1);
	const path = videoFile("Counted", "[Group] 02 - Orbit.mkv");
	saveFileMatches(db, [{ path, animeId: 1, episode: 2 }]);
	await clearFileMatch(db, { path });
	await setFileIgnored(db, { path, ignored: false });
	expect(scans).toEqual([[dirname(path)], [dirname(path)]]);
});

test("switching to Movies moves each single film's match to its file and keeps a hand match", async () => {
	const { sqlite, db } = seeded(3);
	const films = [1, 2, 3].map((id) => {
		const path = videoFile("Films", `Film ${id}`, "film.mkv");
		sqlite.run("update anime set folder = ? where id = ?", [dirname(path), id]);
		return path;
	});
	settings = { ...initial, libraryFolders: [{ path: join(root, "Films"), kind: "series" }] };
	saveFileMatches(db, [{ path: films[0] ?? "", animeId: 3, episode: 1 }]);
	await setLibraryKind(db, { root: join(root, "Films"), kind: "movies" });
	// its rescan runs in the background; scans run one after another, so this waits for it
	await scanLibrary(db);
	expect(readFileMatches(db).map((match) => [match.path, match.animeId])).toEqual([
		[films[0], 3],
		[films[1], 2],
		[films[2], 3],
	]);
});

test("a scan does not read the settings again for every file", async () => {
	const readsFor = async (count: number) => {
		const { db } = seeded(1);
		hits = Array.from({ length: count }, (_, index) => hit(join(root, "Long", `${index + 1}.mkv`), 1, index + 1));
		settingsReads = 0;
		await scanLibrary(db);
		return settingsReads;
	};
	expect(await readsFor(200)).toBe(await readsFor(1));
});

test("a service used for the first time gets one full scan of every library folder, also when a Movies folder or a new episode is already known", async () => {
	const { db } = seeded(1);
	const roots = ["First", "First Movies"].map((name) => join(root, name));
	hits = [hit(videoFile("First", "Show", "01.mkv"), 1, 1)];
	videoFile("First Movies", "Film.mkv");
	settings = { ...initial, libraryFolders: roots.map((path, index) => ({ path, kind: index === 1 ? "movies" : "series" })) };
	await scanAvailableEpisodes(db);
	expect(scans).toEqual([roots]);
	await catchUpLibrary(db);
	expect(scans).toEqual([roots, roots]);
	await catchUpLibrary(db);
	expect(scans).toHaveLength(2);
	// back after it was taken out of the library
	settings = { ...settings, libraryFolders: settings.libraryFolders.slice(1) };
	await catchUpLibrary(db);
	settings = { ...settings, libraryFolders: roots.map((path) => ({ path, kind: "series" })) };
	await catchUpLibrary(db);
	expect(scans.slice(2)).toEqual([[roots[0] ?? ""]]);
});

test("another service's hand matches and rules are taken over and their folders scanned; each service then only uses its own rules", async () => {
	const { db } = seeded(0);
	const other = seeded(0);
	anilist = other.db;
	other.sqlite.run("insert into anime (id, title, type, episodes, average_score, season, airing_status, mal_id) values (900, 'Show', 'TV', 12, 0, '', '', 7)");
	const file = videoFile("Matched", "x.mkv");
	const ruled = join(root, "Ruled");
	videoFile("Ruled", "13.mkv");
	saveFileMatches(other.db, [{ path: file, animeId: 900, episode: 3 }]);
	settings = { ...initial, folderRules: [{ id: "a", path: ruled, season: null, from: 13, to: null, animeId: 900, offset: -12, title: "Show" }] };
	await catchUpLibrary(db);
	expect(readFileMatches(db)).toEqual([{ path: file, animeId: 7, episode: 3 }]);
	expect(settings.folderRules.map((rule) => [rule.service, rule.animeId])).toEqual([
		["anilist", 900],
		["myanimelist", 7],
	]);
	expect(activeFolderRules(db).map((rule) => rule.animeId)).toEqual([7]);
});

import { expect, test } from "bun:test";
import { migratedTestDb } from "../db/test-db";
import { dropRowsForNewFolder, storedEpisode, writeScanRows } from "./library-rows";

const hit = (path: string, episode: number) => ({ path, animeId: 1, episode, size: 100, group: "", resolution: "" });

test("a double-episode file keeps a row per episode, and a rename drops the stale one", () => {
	const { sqlite, db } = migratedTestDb();
	sqlite.run(
		"insert into anime (id, title, titles, type, episodes, duration_minutes, average_score, popularity, season, airing_status, cover_url, banner_url) values (1, 'Show', '{}', 'TV', 12, 24, 0, 0, '', '', '', '')",
	);
	const rows = () => sqlite.query("select path, episode from episode_file order by path, episode").all();
	const scan = (hits: ReturnType<typeof hit>[]) => db.transaction((tx) => writeScanRows(tx, ["D:\\Anime"], hits, () => 0));
	scan([hit("D:\\Anime\\Show\\01-02.mkv", 1), hit("D:\\Anime\\Show\\01-02.mkv", 2), hit("D:\\Anime\\Show\\03.mkv", 3)]);
	expect(rows()).toEqual([
		{ path: "D:\\Anime\\Show\\01-02.mkv", episode: 1 },
		{ path: "D:\\Anime\\Show\\01-02.mkv", episode: 2 },
		{ path: "D:\\Anime\\Show\\03.mkv", episode: 3 },
	]);
	// the same file now parses as episode 2 only: its episode-1 row goes
	scan([hit("D:\\Anime\\Show\\01-02.mkv", 2), hit("D:\\Anime\\Show\\03.mkv", 3)]);
	expect(rows()).toEqual([
		{ path: "D:\\Anime\\Show\\01-02.mkv", episode: 2 },
		{ path: "D:\\Anime\\Show\\03.mkv", episode: 3 },
	]);
});

test("assigning a folder drops the anime's files elsewhere, but not the kept ones or another anime's", () => {
	const { sqlite, db } = migratedTestDb();
	for (const id of [1, 2]) {
		sqlite.run(
			`insert into anime (id, title, titles, type, episodes, duration_minutes, average_score, popularity, season, airing_status, cover_url, banner_url) values (${id}, 'Show', '{}', 'OVA', 1, 24, 0, 0, '', '', '', '')`,
		);
	}
	const film = "/NAS/Movies/Scramble Wars/film.mkv";
	const other = { ...hit("/NAS/TV/Other/01.mkv", 1), animeId: 2 };
	db.transaction((tx) => writeScanRows(tx, ["/NAS"], [hit(film, 1), hit("/NAS/TV/Old/01.mkv", 1), hit("/NAS/TV/Scramble Wars/01.mkv", 1), other], () => 0));
	db.transaction((tx) => dropRowsForNewFolder(tx, 1, "/NAS/TV/Scramble Wars", (path) => path === film));
	expect(sqlite.query("select path from episode_file order by path").all()).toEqual([{ path: film }, { path: other.path }]);
});

test("a file's stored episode is found whatever the case or separators, and a multi-episode file has no single one", () => {
	const { sqlite, db } = migratedTestDb();
	sqlite.run(
		"insert into anime (id, title, titles, type, episodes, duration_minutes, average_score, popularity, season, airing_status, cover_url, banner_url) values (1, 'Show', '{}', 'OVA', 6, 24, 0, 0, '', '', '', '')",
	);
	db.transaction((tx) =>
		writeScanRows(tx, ["D:\\Anime"], [hit("D:\\Anime\\Show\\Show_06_End.mkv", 6), hit("D:\\Anime\\Show\\01-02.mkv", 1), hit("D:\\Anime\\Show\\01-02.mkv", 2)], () => 0),
	);
	expect(storedEpisode(db, "d:/anime/Show/Show_06_End.mkv")).toEqual({ animeId: 1, episode: 6 });
	expect(storedEpisode(db, "D:\\Anime\\Show\\01-02.mkv")).toBeNull();
	expect(storedEpisode(db, "D:\\Anime\\Show\\Show_0")).toBeNull();
});

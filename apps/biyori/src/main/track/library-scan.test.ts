import { expect, test } from "bun:test";
import { migratedTestDb } from "../db/test-db";
import { writeScanRows } from "./library-rows";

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

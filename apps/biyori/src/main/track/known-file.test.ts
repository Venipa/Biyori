import { expect, test } from "bun:test";
import { migratedTestDb } from "../db/test-db";
import { saveFileMatches } from "./file-matches";
import { knownFile } from "./known-file";
import { writeScanRows } from "./library-rows";

test("the library's answer for a playing file: the hand match first, then the scan, nothing for files it does not know", () => {
	const { sqlite, db } = migratedTestDb();
	for (const id of [1, 2]) {
		sqlite.run(`insert into anime (id, title, type, episodes, average_score, season, airing_status) values (${id}, 'Show', 'TV', 13, 0, '', '')`);
	}
	const file = (name: string, episode: number) => ({ path: `/NAS/TV/To Heart/${name}`, animeId: 1, episode, size: 1, group: "", resolution: "" });
	const scanned = file("To_Heart_01_x264_10b.mkv", 1);
	db.transaction((tx) => writeScanRows(tx, ["/NAS"], [scanned, file("02-03.mkv", 2), file("02-03.mkv", 3)], () => 0));
	expect(knownFile(db, scanned.path)).toEqual({ animeId: 1, episode: 1 });
	expect(knownFile(db, "/NAS/TV/To Heart/02-03.mkv")).toBeNull();
	expect(knownFile(db, "/Downloads/To_Heart_01_x264_10b.mkv")).toBeNull();
	saveFileMatches(db, [{ path: scanned.path, animeId: 2, episode: 5 }]);
	expect(knownFile(db, scanned.path)).toMatchObject({ animeId: 2, episode: 5 });
});

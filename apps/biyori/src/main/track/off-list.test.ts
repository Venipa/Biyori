import { expect, mock, test } from "bun:test";
import { migratedTestDb } from "../db/test-db";

mock.module("../settings", () => ({ loadAppSettings: () => ({ titleLanguage: "English", libraryFolders: [] }) }));
const { offListTitle } = await import("./off-list");

test("names a cached title that is not on the list, and nothing else", () => {
	const { sqlite, db } = migratedTestDb();
	const add = sqlite.query("insert into anime (id, title, titles, type, episodes, average_score, season, airing_status) values (?, ?, ?, 'Movie', 1, 0, '', '')");
	add.run(14349, "Little Witch Academia", "{}");
	add.run(20519, "Tamako Love Story", "{}");
	sqlite.run("insert into list_entry (anime_id, status, episodes_watched, last_updated) values (20519, 'Completed', 1, '')");

	expect(offListTitle(db, 14349)).toMatchObject({ id: 14349, title: "Little Witch Academia", type: "Movie" });
	expect(offListTitle(db, 20519)).toBeNull();
	expect(offListTitle(db, 1)).toBeNull();
});

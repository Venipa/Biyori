import { expect, mock, test } from "bun:test";
import { migratedTestDb } from "../db/test-db";

mock.module("../settings", () => ({ loadAppSettings: () => ({ titleLanguage: "English", libraryFolders: [] }) }));
const { offListTitle, removeListEntry } = await import("./off-list");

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

test("a title taken off the list keeps its library files, which a rule can hold", () => {
	const { sqlite, db } = migratedTestDb();
	sqlite.run("insert into anime (id, title, titles, type, episodes, average_score, season, airing_status) values (21138, 'Yona of the Dawn OVA', '{}', 'OVA', 3, 0, '', '')");
	sqlite.run("insert into list_entry (anime_id, status, episodes_watched, last_updated) values (21138, 'Plan to watch', 0, '')");
	sqlite.run("insert into sync_queue (anime_id, mode, payload, created_at) values (21138, 'update', '{}', '')");
	sqlite.run("insert into episode_file (id, anime_id, episode, path, size, created_at) values ('a', 21138, 1, '/NAS/Yona/Yona - S00E01.mkv', 1, '')");
	const count = (table: string) => sqlite.query<{ n: number }, []>(`select count(*) as n from ${table}`).get()?.n;

	removeListEntry(db, 21138);
	expect([count("list_entry"), count("sync_queue"), count("episode_file")]).toEqual([0, 0, 1]);
});

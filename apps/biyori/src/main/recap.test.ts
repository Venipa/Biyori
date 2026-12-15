import { expect, mock, test } from "bun:test";
import { migratedTestDb } from "./db/test-db";

mock.module("electron", () => ({ app: {}, shell: {} }));
mock.module("./settings", () => ({ loadAppSettings: () => ({ titleLanguage: "Romaji" }) }));

const { loadRecap } = await import("./recap");

test("score and note edits in History are not watched episodes", () => {
	const { sqlite, db } = migratedTestDb();
	sqlite.run("insert into anime (id, title, type, episodes, average_score, season, airing_status) values (1, 'Show', 'TV', 12, 0, '', '')");
	sqlite.run("insert into list_entry (anime_id, status, episodes_watched, last_updated, date_completed) values (1, 'Completed', 12, '', '2025-05-20')");
	const log = (id: string, at: string, advanced: number) =>
		sqlite.run("insert into history (id, anime_id, title, episode, last_modified, kind, advanced, account) values (?, 1, 'Show', 5, ?, 'history', ?, 'a:1')", [id, at, advanced]);
	log("old", "2024-06-01 12:00", 1);
	log("watch", "2025-05-10 12:00", 1);
	log("edit", "2025-08-10 12:00", 0);
	const recap = loadRecap(db, "a:1", 2025).recap;
	expect(recap?.monthsFrom).toBe("history");
	expect([recap?.months[4], recap?.months[7]]).toEqual([1, 0]);
});

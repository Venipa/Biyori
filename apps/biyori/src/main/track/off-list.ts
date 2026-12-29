import { and, eq } from "drizzle-orm";
import { displayTitleFromRow } from "../anilist/map";
import type { DatabaseClient } from "../db";
import { anime, history, listEntry, syncQueue } from "../db/schema";
import { loadAppSettings } from "../settings";
import type { OffListTitle } from "./types";

/** The cached anime, or null when it is unknown or already on the list. */
export function offListTitle(db: DatabaseClient, animeId: number): OffListTitle | null {
	const row = db
		.select({ id: anime.id, title: anime.title, titles: anime.titles, coverUrl: anime.coverUrl, type: anime.type, listed: listEntry.animeId })
		.from(anime)
		.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
		.where(eq(anime.id, animeId))
		.get();
	if (!row || row.listed != null) {
		return null;
	}
	return { id: row.id, title: displayTitleFromRow(row.title, row.titles, loadAppSettings().titleLanguage), coverUrl: row.coverUrl, type: row.type };
}

/** Takes the anime off the list with its unsent changes. Its library files stay: a rule or a hand match can hold them without a list entry. */
export function removeListEntry(db: DatabaseClient, animeId: number): void {
	db.transaction((tx) => {
		tx.delete(syncQueue).where(eq(syncQueue.animeId, animeId)).run();
		tx.delete(history)
			.where(and(eq(history.animeId, animeId), eq(history.kind, "queued")))
			.run();
		tx.delete(listEntry).where(eq(listEntry.animeId, animeId)).run();
	});
}

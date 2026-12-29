import { eq } from "drizzle-orm";
import { displayTitleFromRow } from "../anilist/map";
import type { DatabaseClient } from "../db";
import { anime, listEntry } from "../db/schema";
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

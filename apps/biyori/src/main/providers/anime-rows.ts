import { stringifyMediaTitles } from "../../lib/anime-titles";
import type { RelatedMedia } from "../../lib/schemas/related-media";
import type { DatabaseClient } from "../db";
import { anime } from "../db/schema";
import type { AnimeInsert } from "../db/types";

/** Catalog columns only, so library links (folder, fansub, synonyms) survive refreshes. */
export function upsertAnimeRow(db: Pick<DatabaseClient, "insert">, row: AnimeInsert & { id: number }): void {
	const { id: _id, ...catalog } = row;
	db.insert(anime).values(row).onConflictDoUpdate({ target: anime.id, set: catalog }).run();
}

/** Stub rows so related anime open; full data loads when visited. */
export function insertRelatedStubs(db: Pick<DatabaseClient, "insert">, related: RelatedMedia[]): void {
	for (const item of related) {
		if (item.mediaType !== "ANIME") {
			continue;
		}
		db.insert(anime)
			.values({
				id: item.id,
				title: item.title,
				titles: stringifyMediaTitles({ romaji: item.title }),
				type: "TV",
				episodes: 0,
				averageScore: 0,
				season: "",
				airingStatus: "Finished airing",
				coverUrl: item.coverUrl,
			})
			.onConflictDoNothing()
			.run();
	}
}

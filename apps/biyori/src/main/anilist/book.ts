import { z } from "zod";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import type { DatabaseClient } from "../db";
import { cachedBookBody } from "../providers/book-cache";
import type { BookResult } from "../providers/types";
import { anilistGraphql } from "./client";
import { anilistMediaSchema, toAnimeRow, toRelatedMedia } from "./map";
import { GET_MANGA_BY_ID } from "./queries";

export const bookMediaSchema = anilistMediaSchema.extend({
	chapters: z.number().nullable().optional(),
	volumes: z.number().nullable().optional(),
});

export type BookMedia = z.infer<typeof bookMediaSchema>;

const PUBLISHING: Record<string, string> = { RELEASING: "Publishing", FINISHED: "Finished" };

export function toAnilistBook(media: BookMedia, titleLanguage: TitleLanguage): BookResult {
	const row = toAnimeRow(media, titleLanguage);
	return {
		row: {
			...row,
			episodes: 0,
			producers: "[]",
			season: media.startDate?.year ? String(media.startDate.year) : "",
			airingStatus: PUBLISHING[media.status ?? ""] ?? row.airingStatus,
		},
		related: toRelatedMedia(media, titleLanguage),
		chapters: media.chapters ?? 0,
		volumes: media.volumes ?? 0,
	};
}

/** A manga or novel from AniList, cached under "manga:<id>"; nothing goes into the anime or list tables. */
export async function loadAnilistBook(db: Pick<DatabaseClient, "select" | "insert">, id: number, titleLanguage: TitleLanguage, signal?: AbortSignal): Promise<BookResult> {
	const body = await cachedBookBody(
		db,
		`manga:${id}`,
		async () => {
			const data = await anilistGraphql<{ Media: unknown }>({ query: GET_MANGA_BY_ID, variables: { id }, signal });
			if (data.Media == null) {
				throw new Error(`AniList media ${id} not found`);
			}
			return data.Media;
		},
		(value) => bookMediaSchema.safeParse(value).success,
	);
	return toAnilistBook(bookMediaSchema.parse(body), titleLanguage);
}

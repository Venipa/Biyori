import { eq } from "drizzle-orm";
import { z } from "zod";
import { ANIME_STALE_MS } from "../../lib/anime-stale";
import type { DatabaseClient } from "../db";
import { relationsCache } from "../db/schema";
import { anilistGraphql } from "./client";
import { anilistMediaSchema } from "./map";
import { GET_MANGA_BY_ID } from "./queries";

export const bookMediaSchema = anilistMediaSchema.extend({
	chapters: z.number().nullable().optional(),
	volumes: z.number().nullable().optional(),
});

export type BookMedia = z.infer<typeof bookMediaSchema>;

function parseBody(body: string): BookMedia | null {
	try {
		return bookMediaSchema.safeParse(JSON.parse(body)).data ?? null;
	} catch {
		return null;
	}
}

/**
 * A manga or novel from AniList. The raw media JSON is kept in relations_cache under "manga:<id>"
 * (a title-language change re-maps it without a refetch); nothing goes into the anime or list tables.
 * shortcut: cached entries are never pruned; tiny rows, prune them if book pages ever get bulk use.
 */
export async function loadBookMedia(db: Pick<DatabaseClient, "select" | "insert">, id: number, signal?: AbortSignal): Promise<BookMedia> {
	const key = `manga:${id}`;
	const cached = (await db.select().from(relationsCache).where(eq(relationsCache.id, key)).limit(1))[0];
	const fromCache = cached ? parseBody(cached.body) : null;
	if (fromCache && cached && Date.now() - Date.parse(cached.fetchedAt) < ANIME_STALE_MS) {
		return fromCache;
	}
	try {
		const data = await anilistGraphql<{ Media: unknown }>({ query: GET_MANGA_BY_ID, variables: { id }, signal });
		if (data.Media == null) {
			throw new Error(`AniList media ${id} not found`);
		}
		const media = bookMediaSchema.parse(data.Media);
		const body = JSON.stringify(data.Media);
		const fetchedAt = new Date().toISOString();
		await db.insert(relationsCache).values({ id: key, body, fetchedAt }).onConflictDoUpdate({ target: relationsCache.id, set: { body, fetchedAt } });
		return media;
	} catch (error) {
		// offline or rate-limited: an old copy beats an error page
		if (fromCache) {
			return fromCache;
		}
		throw error;
	}
}

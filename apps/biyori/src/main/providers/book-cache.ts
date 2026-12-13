import { eq } from "drizzle-orm";
import type { z } from "zod";
import { ANIME_STALE_MS } from "../../lib/anime-stale";
import type { DatabaseClient } from "../db";
import { relationsCache } from "../db/schema";

/**
 * A manga/novel response cached in relations_cache under `key`: the raw body, so a title-language change re-maps it without a refetch.
 * Fresh copies skip the network; offline or rate-limited, an old copy beats an error page.
 * shortcut: cached entries are never pruned; tiny rows, prune them if book pages ever get bulk use.
 */
export async function cachedBookBody<T>(
	db: Pick<DatabaseClient, "select" | "insert">,
	key: string,
	schema: z.ZodType<T>,
	fetchBody: () => Promise<unknown>,
	now = Date.now(),
): Promise<T> {
	const cached = (await db.select().from(relationsCache).where(eq(relationsCache.id, key)).limit(1))[0];
	const fromCache = cached ? parseCached(cached.body, schema) : null;
	if (fromCache != null && cached && now - Date.parse(cached.fetchedAt) < ANIME_STALE_MS) {
		return fromCache;
	}
	try {
		const body = await fetchBody();
		const parsed = schema.parse(body);
		const text = JSON.stringify(body);
		const fetchedAt = new Date(now).toISOString();
		await db
			.insert(relationsCache)
			.values({ id: key, body: text, fetchedAt })
			.onConflictDoUpdate({ target: relationsCache.id, set: { body: text, fetchedAt } });
		return parsed;
	} catch (error) {
		if (fromCache != null) {
			return fromCache;
		}
		throw error;
	}
}

function parseCached<T>(body: string, schema: z.ZodType<T>): T | null {
	try {
		return schema.safeParse(JSON.parse(body)).data ?? null;
	} catch {
		return null;
	}
}

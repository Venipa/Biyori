import { eq } from "drizzle-orm";
import { ANIME_STALE_MS } from "../../lib/anime-stale";
import type { DatabaseClient } from "../db";
import { relationsCache } from "../db/schema";

/**
 * A manga/novel response body cached in relations_cache under `key`: the raw body, so a title-language change re-maps it without a refetch.
 * Fresh copies skip the network; offline or rate-limited, an old copy beats an error page.
 * shortcut: cached entries are never pruned; tiny rows, prune them if book pages ever get bulk use.
 */
export async function cachedBookBody(
	db: Pick<DatabaseClient, "select" | "insert">,
	key: string,
	fetchBody: () => Promise<unknown>,
	usable: (body: unknown) => boolean,
): Promise<unknown> {
	const cached = (await db.select().from(relationsCache).where(eq(relationsCache.id, key)).limit(1))[0];
	let fromCache: unknown = null;
	try {
		fromCache = cached ? JSON.parse(cached.body) : null;
	} catch {
		fromCache = null;
	}
	const cacheOk = fromCache != null && usable(fromCache);
	if (cacheOk && cached && Date.now() - Date.parse(cached.fetchedAt) < ANIME_STALE_MS) {
		return fromCache;
	}
	try {
		const body = await fetchBody();
		const text = JSON.stringify(body);
		const fetchedAt = new Date().toISOString();
		await db
			.insert(relationsCache)
			.values({ id: key, body: text, fetchedAt })
			.onConflictDoUpdate({ target: relationsCache.id, set: { body: text, fetchedAt } });
		return body;
	} catch (error) {
		if (cacheOk) {
			return fromCache;
		}
		throw error;
	}
}

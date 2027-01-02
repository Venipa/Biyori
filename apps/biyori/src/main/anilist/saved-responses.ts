import { createHash } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, eq, like, lt } from "drizzle-orm";
import type { DatabaseClient } from "../db";
import { relationsCache } from "../db/schema";

const DAY = 24 * 60 * 60 * 1000;
/** Older rows are deleted: this is a cache of pages the user opened, not a copy of AniList. */
const KEEP_MS = 7 * DAY;
const PREFIX = "anilist-page:";
let pruned = false;

/** Per account: answers hold the viewer's own votes and the people they follow. A changed query misses, so old shapes are never read. */
export const savedKey = (userId: number, query: string, variables: Record<string, unknown>) =>
	`${PREFIX}${userId}:${createHash("sha256")
		.update(JSON.stringify([query, variables]))
		.digest("hex")}`;

/** The raw answer, so a changed title language or adult setting maps it again without a request. */
export function readSaved<T>(db: DatabaseClient, key: string): { data: T; savedAt: number } | null {
	const row = db.select().from(relationsCache).where(eq(relationsCache.id, key)).get();
	return row ? { data: JSON.parse(row.body) as T, savedAt: Date.parse(row.fetchedAt) } : null;
}

export function saveResponse(db: DatabaseClient, key: string, data: unknown, now = Date.now()): void {
	if (!pruned) {
		// once per run: it walks every row
		pruned = true;
		db.delete(relationsCache)
			.where(and(like(relationsCache.id, `${PREFIX}%`), lt(relationsCache.fetchedAt, new Date(now - KEEP_MS).toISOString())))
			.run();
	}
	const row = { body: JSON.stringify(data), fetchedAt: new Date(now).toISOString() };
	db.insert(relationsCache)
		.values({ id: key, ...row })
		.onConflictDoUpdate({ target: relationsCache.id, set: row })
		.run();
}

/** On sign-out. */
export function clearSavedResponses(db: DatabaseClient): void {
	db.delete(relationsCache)
		.where(like(relationsCache.id, `${PREFIX}%`))
		.run();
}

export const savedForADay = <T>(db: DatabaseClient, key: string, load: () => Promise<T>, now = Date.now()): Promise<T> => savedFor(DAY, db, key, load, now);

/** Loads at most once per `maxAge`. When AniList cannot be reached, an older copy beats an error. */
export async function savedFor<T>(maxAge: number, db: DatabaseClient, key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
	const saved = readSaved<T>(db, key);
	if (saved && now - saved.savedAt < maxAge) {
		return saved.data;
	}
	try {
		const data = await load();
		saveResponse(db, key, data, now);
		return data;
	} catch (error) {
		if (saved && !(error instanceof TRPCError && error.code === "UNAUTHORIZED")) {
			return saved.data;
		}
		throw error;
	}
}

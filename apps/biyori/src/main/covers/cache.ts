import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { logger } from "@biyori/logger";
import { and, eq, inArray, lt, notInArray } from "drizzle-orm";
import type { MediaImageKind } from "../../lib/schemas/media-image";
import type { DatabaseClient } from "../db";
import { anime, listEntry, mediaCache } from "../db/schema";
import { trackedFetch } from "../http-stats";
import { appCacheDir } from "../lib/app-paths";
import { isAllowedMediaUrl } from "./allowed-url";

export class MediaCacheError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "MediaCacheError";
	}
}

const ALLOWED_MIME = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

export type CachedMediaImage = {
	mime: string;
	bytes: Buffer;
};

function fileNameFor(kind: MediaImageKind, animeId: number, sourceUrl: string): string {
	const hash = createHash("sha256").update(sourceUrl).digest("hex").slice(0, 16);
	return `${kind}-${animeId}-${hash}`;
}

async function downloadImage(kind: MediaImageKind, url: string): Promise<CachedMediaImage> {
	if (!isAllowedMediaUrl(kind, url)) {
		throw new MediaCacheError(`Prohibited ${kind} URL`);
	}
	const response = await trackedFetch(url, {
		headers: { Accept: "image/*", "User-Agent": "Biyori/1.0" },
		signal: AbortSignal.timeout(15_000),
	});
	if (!response.ok) {
		throw new MediaCacheError(`${kind} download failed (${response.status})`);
	}
	const mime = (response.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim().toLowerCase();
	if (!ALLOWED_MIME.has(mime)) {
		throw new MediaCacheError(`Unsupported ${kind} type: ${mime}`);
	}
	return { mime, bytes: Buffer.from(await response.arrayBuffer()) };
}

const PRUNE_AGE_MS = 60 * 24 * 3600_000;
const PRUNE_EVERY_MS = 3600_000;
let lastPrune = 0;

/** Drops cache rows and files older than 60 days for titles that are not on the list. */
export async function pruneMediaCache(db: DatabaseClient, dir = appCacheDir(), now = Date.now()): Promise<number> {
	const stale = await db
		.select({ id: mediaCache.id, fileName: mediaCache.fileName })
		.from(mediaCache)
		.where(and(lt(mediaCache.fetchedAt, new Date(now - PRUNE_AGE_MS).toISOString()), notInArray(mediaCache.animeId, db.select({ id: listEntry.animeId }).from(listEntry))));
	for (const row of stale) {
		// only plain names, so a bad row can never reach outside the cache dir
		if (row.fileName && basename(row.fileName) === row.fileName) {
			await rm(join(dir, row.fileName), { force: true });
		}
	}
	if (stale.length) {
		await db.delete(mediaCache).where(
			inArray(
				mediaCache.id,
				stale.map((row) => row.id),
			),
		);
	}
	return stale.length;
}

/**
 * Cache-first cover/banner bytes. The source URL is the local anime row's, else `fallbackUrl` (titles not in the list).
 * Hit: cached file whose source URL matches (or no URL known). Miss: download, replace the old file, upsert media_cache.
 */
export async function resolveMediaImage(db: DatabaseClient, input: { animeId: number; kind: MediaImageKind; fallbackUrl?: string }): Promise<CachedMediaImage> {
	const id = `${input.kind}:${input.animeId}`;
	const [cached] = await db.select().from(mediaCache).where(eq(mediaCache.id, id)).limit(1);
	const [row] = await db.select({ coverUrl: anime.coverUrl, bannerUrl: anime.bannerUrl }).from(anime).where(eq(anime.id, input.animeId)).limit(1);
	const sourceUrl = ((input.kind === "banner" ? row?.bannerUrl : row?.coverUrl) || input.fallbackUrl || "").trim();

	if (cached?.mime && cached.fileName && (!sourceUrl || cached.sourceUrl === sourceUrl)) {
		const file = join(appCacheDir(), cached.fileName);
		if (existsSync(file)) {
			return { mime: cached.mime, bytes: await readFile(file) };
		}
	}
	if (!sourceUrl) {
		throw new MediaCacheError(`No ${input.kind} URL to fetch`);
	}

	const downloaded = await downloadImage(input.kind, sourceUrl);
	const fileName = fileNameFor(input.kind, input.animeId, sourceUrl);
	if (cached?.fileName && cached.fileName !== fileName) {
		await rm(join(appCacheDir(), cached.fileName), { force: true });
	}
	await writeFile(join(appCacheDir(), fileName), downloaded.bytes);
	const fetchedAt = new Date().toISOString();
	await db
		.insert(mediaCache)
		.values({ id, kind: input.kind, animeId: input.animeId, sourceUrl, mime: downloaded.mime, fileName, fetchedAt })
		.onConflictDoUpdate({ target: mediaCache.id, set: { sourceUrl, mime: downloaded.mime, fileName, fetchedAt } });
	if (Date.now() - lastPrune > PRUNE_EVERY_MS) {
		lastPrune = Date.now();
		void pruneMediaCache(db).catch((error: unknown) => logger.warn("media cache prune failed", error));
	}
	return downloaded;
}

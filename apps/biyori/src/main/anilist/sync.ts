import { logger } from "@biyori/logger";
import { count, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { parseScoreFormat } from "../../lib/anilist-score";
import { isAnimeStale } from "../../lib/anime-stale";
import { stringifyMediaTitles } from "../../lib/anime-titles";
import { changedSince } from "../../lib/list-sync-delta";
import type { AnilistMediaCardCached } from "../../lib/schemas/anilist-media-card";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import type { RelatedMedia } from "../../lib/schemas/related-media";
import type { AnilistSeasonName, SeasonItem } from "../../lib/schemas/seasons";
import { type ServicePrefs, titleLanguageFromService } from "../../lib/service-prefs";
import type { DatabaseClient } from "../db";
import { anime, listEntry, syncQueue } from "../db/schema";
import type { Anime, AnimeInsert, ListEntryInsert } from "../db/types";
import { listedAiringRows } from "../providers/anime-rows";
import { loadAppSettings } from "../settings";
import { AnilistApiError, anilistGraphql } from "./client";
import {
	type AnilistMedia,
	type AnilistMediaList,
	type AnilistMediaStatus,
	anilistMediaListSchema,
	anilistMediaSchema,
	mediaListCollectionSchema,
	parseStoredTitles,
	searchPageSchema,
	toAnimeRow,
	toListEntryRow,
	toMediaCard,
	toMediaCardCached,
	toRelatedMedia,
	viewerSchema,
} from "./map";
import {
	DELETE_MEDIA_LIST_ENTRY,
	GET_ALL_ANIMES_FROM_UID,
	GET_ANIMES_CHANGED,
	GET_CURRENT_USER,
	GET_MEDIA_BY_ID,
	GET_MEDIA_LIVE,
	MEDIA_LIST_ENTRY_ID,
	SAVE_MEDIA_LIST_ENTRY,
	SEARCH_MEDIA,
	SEASON_MEDIA,
} from "./queries";

const INSERT_CHUNK = 40;

function chunkRows<T>(rows: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < rows.length; i += size) {
		out.push(rows.slice(i, i + size));
	}
	return out;
}

export async function fetchViewer(
	token: string,
	signal?: AbortSignal,
): Promise<{
	id: number;
	name: string;
	avatarUrl: string | null;
	bannerUrl: string | null;
	scoreFormat: ReturnType<typeof parseScoreFormat>;
	prefs: ServicePrefs;
}> {
	const data = await anilistGraphql<{ Viewer: unknown }>({
		query: GET_CURRENT_USER,
		token,
		signal,
	});
	const viewer = viewerSchema.parse(data.Viewer);
	const avatarUrl = viewer.avatar?.large?.trim() || null;
	return {
		id: viewer.id,
		name: viewer.name,
		avatarUrl,
		bannerUrl: viewer.bannerImage?.trim() || null,
		scoreFormat: parseScoreFormat(viewer.mediaListOptions?.scoreFormat),
		prefs: {
			titleLanguage: titleLanguageFromService(viewer.options?.titleLanguage),
			showAdult: viewer.options?.displayAdultContent ?? null,
			ratingSystem: null,
		},
	};
}

async function forEachMediaListChunk(
	options: { token: string; userId: number; signal?: AbortSignal },
	onChunk: (entries: AnilistMediaList[]) => Promise<void> | void,
): Promise<void> {
	let chunk = 1;
	for (;;) {
		if (options.signal?.aborted) {
			throw new DOMException("Aborted", "AbortError");
		}
		const data = await anilistGraphql<{ MediaListCollection: unknown }>({
			query: GET_ALL_ANIMES_FROM_UID,
			variables: { id: options.userId, chunk },
			token: options.token,
			signal: options.signal,
		});
		const collection = mediaListCollectionSchema.parse(data.MediaListCollection);
		const entries: AnilistMediaList[] = [];
		for (const list of collection.lists ?? []) {
			for (const entry of list?.entries ?? []) {
				if (!entry) {
					continue;
				}
				entries.push(entry);
			}
		}
		await onChunk(entries);
		if (!collection.hasNextChunk) {
			break;
		}
		chunk += 1;
	}
}

export async function searchAniListMedia(options: {
	token?: string;
	query: string;
	page: number;
	titleLanguage?: "Romaji" | "English" | "Native";
}): Promise<{ items: SeasonItem[]; hasNextPage: boolean }> {
	const data = await anilistGraphql<{ Page: unknown }>({
		query: SEARCH_MEDIA,
		variables: {
			query: options.query,
			page: options.page,
		},
		token: options.token,
	});
	const page = searchPageSchema.parse(data.Page);
	const items = (page.media ?? []).filter((item): item is AnilistMedia => Boolean(item)).map((item) => toMediaCard(item, options.titleLanguage));
	return {
		items,
		hasNextPage: Boolean(page.pageInfo?.hasNextPage),
	};
}

/** One season's AniList cards (uncached; see providers/season.ts). */
export async function fetchAniListSeasonItems(options: { token?: string; season: AnilistSeasonName; seasonYear: number; signal?: AbortSignal }): Promise<AnilistMediaCardCached[]> {
	const items: AnilistMediaCardCached[] = [];
	let page = 1;
	for (;;) {
		if (options.signal?.aborted) {
			throw new DOMException("Aborted", "AbortError");
		}
		const data = await anilistGraphql<{ Page: unknown }>({
			query: SEASON_MEDIA,
			variables: {
				season: options.season,
				seasonYear: options.seasonYear,
				page,
			},
			token: options.token,
			signal: options.signal,
		});
		const parsed = searchPageSchema.parse(data.Page);
		for (const media of parsed.media ?? []) {
			if (media) {
				items.push(toMediaCardCached(media));
			}
		}
		if (!parsed.pageInfo?.hasNextPage) {
			return items;
		}
		page += 1;
	}
}

/** Removes the entry from the user's AniList list; an entry that is already gone counts as removed. */
export async function deleteMediaListEntry(options: { token: string; userId: number; mediaId: number; entryId: number | null }): Promise<void> {
	try {
		let entryId = options.entryId;
		if (entryId == null) {
			const found = await anilistGraphql<{ MediaList: { id: number } | null }>({
				query: MEDIA_LIST_ENTRY_ID,
				variables: { mediaId: options.mediaId, userId: options.userId },
				token: options.token,
			});
			entryId = found.MediaList?.id ?? null;
		}
		if (entryId != null) {
			await anilistGraphql({ query: DELETE_MEDIA_LIST_ENTRY, variables: { id: entryId }, token: options.token });
		}
	} catch (error) {
		if (!(error instanceof AnilistApiError && error.status === 404)) {
			throw error;
		}
		// the stored id can be stale (removed and re-added on the site): look the entry up by title once
		if (options.entryId != null) {
			await deleteMediaListEntry({ ...options, entryId: null });
		}
	}
}

export async function saveMediaListEntry(options: {
	token: string;
	mediaId: number;
	status?: AnilistMediaStatus;
	progress?: number;
	score?: number | null;
	repeat?: number;
	notes?: string;
	startedAt?: { year: number | null; month: number | null; day: number | null };
	completedAt?: { year: number | null; month: number | null; day: number | null };
}): Promise<AnilistMediaList> {
	const data = await anilistGraphql<{ SaveMediaListEntry: unknown }>({
		query: SAVE_MEDIA_LIST_ENTRY,
		variables: {
			mediaId: options.mediaId,
			status: options.status,
			progress: options.progress,
			// list_entry.score is 0-100 (read as score(format: POINT_100)); scoreRaw writes that scale whatever the user's format, like Taiga
			scoreRaw: options.score === undefined ? undefined : Math.min(100, Math.max(0, Math.round(options.score ?? 0))),
			repeat: options.repeat,
			notes: options.notes,
			startedAt: options.startedAt,
			completedAt: options.completedAt,
		},
		token: options.token,
	});
	return anilistMediaListSchema.parse(data.SaveMediaListEntry);
}

export async function upsertAnimeFromMedia(
	db: Pick<DatabaseClient, "select" | "insert" | "update">,
	media: AnilistMedia,
	titleLanguage: "Romaji" | "English" | "Native" = "Romaji",
	fresh?: { related: RelatedMedia[]; staleAt: string },
): Promise<Pick<Anime, "id" | "coverUrl" | "bannerUrl">> {
	const animeRow = toAnimeRow(media, titleLanguage);
	const existing = await db.select({ id: anime.id }).from(anime).where(eq(anime.id, media.id)).limit(1);
	const freshPatch = fresh
		? {
				related: JSON.stringify(fresh.related),
				staleAt: fresh.staleAt,
			}
		: {};

	if (existing[0]) {
		await db
			.update(anime)
			.set({
				title: animeRow.title,
				startDate: animeRow.startDate,
				titles: animeRow.titles,
				type: animeRow.type,
				episodes: animeRow.episodes,
				durationMinutes: animeRow.durationMinutes,
				averageScore: animeRow.averageScore,
				popularity: animeRow.popularity,
				isAdult: animeRow.isAdult,
				country: animeRow.country,
				ratedRank: animeRow.ratedRank,
				popularRank: animeRow.popularRank,
				season: animeRow.season,
				airingStatus: animeRow.airingStatus,
				genres: animeRow.genres,
				tags: animeRow.tags,
				producers: animeRow.producers,
				synopsis: animeRow.synopsis,
				lastAiredEpisode: animeRow.lastAiredEpisode,
				nextAiringAt: animeRow.nextAiringAt,
				endDate: animeRow.endDate,
				coverUrl: animeRow.coverUrl,
				bannerUrl: animeRow.bannerUrl,
				malId: animeRow.malId,
				...freshPatch,
			})
			.where(eq(anime.id, media.id));
	} else {
		await db.insert(anime).values({ ...animeRow, ...freshPatch });
	}

	return {
		id: media.id,
		coverUrl: animeRow.coverUrl || "",
		bannerUrl: animeRow.bannerUrl || "",
	} satisfies Pick<Anime, "id" | "coverUrl" | "bannerUrl">;
}

/** Fetch AniList when missing or stale. Writes related media. */
export async function ensureAnimeCached(options: {
	db: Pick<DatabaseClient, "select" | "insert" | "update">;
	id: number;
	token?: string;
	titleLanguage: "Romaji" | "English" | "Native";
	signal?: AbortSignal;
}): Promise<{ id: number }> {
	const existing = await options.db.select({ id: anime.id, titles: anime.titles, staleAt: anime.staleAt }).from(anime).where(eq(anime.id, options.id)).limit(1);
	if (existing[0] && parseStoredTitles(existing[0].titles) && !isAnimeStale(existing[0].staleAt)) {
		return { id: existing[0].id };
	}

	const data = await anilistGraphql<{ Media: unknown }>({
		query: GET_MEDIA_BY_ID,
		variables: { id: options.id },
		token: options.token,
		signal: options.signal,
	});
	if (data.Media == null) {
		throw new Error(`AniList media ${options.id} not found`);
	}
	const media = anilistMediaSchema.parse(data.Media);
	const related = toRelatedMedia(media, options.titleLanguage);
	const upserted = await upsertAnimeFromMedia(options.db, media, options.titleLanguage, {
		related,
		staleAt: new Date().toISOString(),
	});
	await upsertRelatedCatalog(options.db, related);
	return { id: upserted.id };
}

async function upsertRelatedCatalog(db: Pick<DatabaseClient, "insert">, items: RelatedMedia[]): Promise<void> {
	for (const item of items) {
		if (item.mediaType !== "ANIME") {
			continue;
		}
		await db
			.insert(anime)
			.values({
				id: item.id,
				title: item.title,
				titles: stringifyMediaTitles({ romaji: item.title }),
				type: item.format,
				episodes: item.episodes,
				durationMinutes: 0,
				averageScore: 0,
				popularity: 0,
				season: "",
				airingStatus: "Finished airing",
				coverUrl: item.coverUrl,
				bannerUrl: "",
			})
			// a stub only: a fully loaded title (user's title language, real episode count) must not be overwritten by a relation edge
			.onConflictDoNothing({ target: anime.id });
	}
}

export async function upsertMediaList(
	db: Pick<DatabaseClient, "select" | "insert" | "update" | "delete">,
	entry: AnilistMediaList,
	titleLanguage: "Romaji" | "English" | "Native" = "Romaji",
): Promise<Pick<Anime, "id" | "coverUrl" | "bannerUrl"> | null> {
	const media = entry.media;
	if (!media) {
		return null;
	}

	const upserted = await upsertAnimeFromMedia(db, media, titleLanguage);
	const listRow = toListEntryRow(upserted.id, entry);
	const existingEntry = await db.select().from(listEntry).where(eq(listEntry.animeId, upserted.id)).limit(1);

	if (existingEntry[0]) {
		await db
			.update(listEntry)
			.set({
				...listRow,
				dateStarted: listRow.dateStarted ?? existingEntry[0].dateStarted,
				dateCompleted: listRow.dateCompleted ?? existingEntry[0].dateCompleted,
				started: listRow.started ?? existingEntry[0].started,
				completed: listRow.completed ?? existingEntry[0].completed,
			})
			.where(eq(listEntry.animeId, upserted.id));
	} else {
		await db.insert(listEntry).values(listRow);
	}

	return upserted;
}

function writeListChunk(db: DatabaseClient, entries: AnilistMediaList[], titleLanguage: TitleLanguage, queued: Set<number>): { ids: number[] } {
	const animeRows: AnimeInsert[] = [];
	const listRows: ListEntryInsert[] = [];
	const ids: number[] = [];
	const seen = new Set<number>();
	for (const entry of entries) {
		if (!entry.media) {
			// still listed: keep the local row away from the stale-delete
			if (entry.mediaId != null) {
				ids.push(entry.mediaId);
			}
			continue;
		}
		if (seen.has(entry.media.id)) {
			continue;
		}
		seen.add(entry.media.id);
		const row = toAnimeRow(entry.media, titleLanguage);
		animeRows.push(row);
		if (!queued.has(row.id)) {
			listRows.push(toListEntryRow(row.id, entry));
		}
		ids.push(row.id);
	}
	if (animeRows.length === 0) {
		return { ids };
	}
	db.transaction((tx) => {
		for (const part of chunkRows(animeRows, INSERT_CHUNK)) {
			tx.insert(anime)
				.values(part)
				.onConflictDoUpdate({
					target: anime.id,
					set: {
						title: sql`excluded.title`,
						startDate: sql`excluded.start_date`,
						titles: sql`excluded.titles`,
						type: sql`excluded.type`,
						episodes: sql`excluded.episodes`,
						durationMinutes: sql`excluded.duration_minutes`,
						averageScore: sql`excluded.average_score`,
						popularity: sql`excluded.popularity`,
						isAdult: sql`excluded.is_adult`,
						country: sql`excluded.country`,
						ratedRank: sql`excluded.rated_rank`,
						popularRank: sql`excluded.popular_rank`,
						season: sql`excluded.season`,
						airingStatus: sql`excluded.airing_status`,
						genres: sql`excluded.genres`,
						tags: sql`excluded.tags`,
						producers: sql`excluded.producers`,
						synopsis: sql`excluded.synopsis`,
						lastAiredEpisode: sql`excluded.last_aired_episode`,
						nextAiringAt: sql`excluded.next_airing_at`,
						endDate: sql`excluded.end_date`,
						coverUrl: sql`excluded.cover_url`,
						bannerUrl: sql`excluded.banner_url`,
						malId: sql`excluded.mal_id`,
					},
				})
				.run();
		}
		for (const part of chunkRows(listRows, INSERT_CHUNK)) {
			tx.insert(listEntry)
				.values(part)
				.onConflictDoUpdate({
					target: listEntry.animeId,
					set: {
						status: sql`excluded.status`,
						episodesWatched: sql`excluded.episodes_watched`,
						score: sql`excluded.score`,
						started: sql`excluded.started`,
						completed: sql`excluded.completed`,
						lastUpdated: sql`excluded.last_updated`,
						timesRewatched: sql`excluded.times_rewatched`,
						rewatching: sql`excluded.rewatching`,
						notes: sql`excluded.notes`,
						dateStarted: sql`excluded.date_started`,
						dateCompleted: sql`excluded.date_completed`,
						remoteEntryId: sql`excluded.remote_entry_id`,
						private: sql`excluded.private`,
					},
				})
				.run();
		}
	});
	return { ids };
}

/** Anime ids with an unsent local edit; list imports leave those rows alone so the edit is not reverted. */
export function queuedAnimeIds(db: DatabaseClient): Set<number> {
	return new Set(
		db
			.select({ id: syncQueue.animeId })
			.from(syncQueue)
			.all()
			.map((row) => row.id),
	);
}

/** Drops local rows the service no longer lists; rows with an unsent edit stay (a new title is not on the remote list until it is sent). */
export function deleteStaleListEntries(db: DatabaseClient, keepIds: number[]): void {
	const notQueued = sql`${listEntry.animeId} not in (select ${syncQueue.animeId} from ${syncQueue})`;
	db.transaction((tx) => {
		if (keepIds.length === 0) {
			// an empty answer is far more often a hiccup than a list cleared on the site: keep the rows, the next import corrects them
			logger.warn("full import returned no entries; keeping the local list");
			return;
		}
		tx.run(sql`create temp table if not exists anilist_list_keep (id integer primary key)`);
		tx.run(sql`delete from anilist_list_keep`);
		for (const part of chunkRows(keepIds, INSERT_CHUNK)) {
			tx.run(
				sql`insert into anilist_list_keep (id) values ${sql.join(
					part.map((id) => sql`(${id})`),
					sql`, `,
				)}`,
			);
		}
		tx.delete(listEntry).where(sql`${listEntry.animeId} not in (select id from anilist_list_keep) and ${notQueued}`).run();
	});
}

export async function syncAniListList(
	db: DatabaseClient,
	options: {
		token: string;
		userId: number;
		signal?: AbortSignal;
		onProgress?: (processed: number, wrote: number) => void;
	},
): Promise<number> {
	const { titleLanguage } = loadAppSettings();
	const syncedIds = new Set<number>();
	let processed = 0;
	await forEachMediaListChunk(
		{
			token: options.token,
			userId: options.userId,
			signal: options.signal,
		},
		(entries) => {
			if (options.signal?.aborted) {
				throw new DOMException("Aborted", "AbortError");
			}
			// read per chunk: an edit queued while earlier chunks loaded must win over this one
			const written = writeListChunk(db, entries, titleLanguage, queuedAnimeIds(db));
			for (const id of written.ids) {
				syncedIds.add(id);
			}
			processed += entries.length;
			options.onProgress?.(processed, written.ids.length);
		},
	);
	if (options.signal?.aborted) {
		throw new DOMException("Aborted", "AbortError");
	}
	deleteStaleListEntries(db, [...syncedIds]);
	return syncedIds.size;
}

const changedPageSchema = z.object({
	pageInfo: z.object({ hasNextPage: z.boolean().nullable().optional() }).nullable().optional(),
	mediaList: z.array(anilistMediaListSchema.nullable()).nullable().optional(),
});

/** Entries changed since `since` (newest first, stops at the first older one); returns the stored list size. Deletions need a full import. */
export async function syncAniListChanges(
	db: DatabaseClient,
	options: { token: string; userId: number; since: string; signal?: AbortSignal; onProgress?: (processed: number, wrote: number) => void },
): Promise<number> {
	const { titleLanguage } = loadAppSettings();
	const cutoff = Date.parse(options.since) / 1000;
	let processed = 0;
	for (let page = 1; ; page += 1) {
		const data = await anilistGraphql<{ Page: unknown }>({ query: GET_ANIMES_CHANGED, variables: { id: options.userId, page }, token: options.token, signal: options.signal });
		const parsed = changedPageSchema.parse(data.Page);
		const entries = (parsed.mediaList ?? []).filter((entry): entry is AnilistMediaList => entry != null);
		const changed = changedSince(entries, cutoff);
		const written = writeListChunk(db, changed, titleLanguage, queuedAnimeIds(db));
		processed += changed.length;
		options.onProgress?.(processed, written.ids.length);
		if (changed.length < entries.length || !parsed.pageInfo?.hasNextPage) {
			break;
		}
	}
	return db.select({ total: count() }).from(listEntry).get()?.total ?? 0;
}

const LIVE_PAGE = 25;

export async function syncAniListLive(
	db: DatabaseClient,
	options: {
		token: string;
		signal?: AbortSignal;
	},
): Promise<number> {
	const { titleLanguage } = loadAppSettings();
	const ids = [...new Set(listedAiringRows(db).map((row) => row.id))];
	if (ids.length === 0) {
		return 0;
	}
	const staleAt = new Date().toISOString();
	let wrote = 0;
	for (const part of chunkRows(ids, LIVE_PAGE)) {
		if (options.signal?.aborted) {
			throw new DOMException("Aborted", "AbortError");
		}
		const data = await anilistGraphql<{ Page: unknown }>({
			query: GET_MEDIA_LIVE,
			variables: { ids: part, page: 1 },
			token: options.token,
			signal: options.signal,
		});
		const page = searchPageSchema.parse(data.Page);
		const patches: Array<{
			id: number;
			episodes: number;
			airingStatus: string;
			lastAiredEpisode: number;
			nextAiringAt: string | null;
			endDate: string | null;
			related: string;
			staleAt: string;
		}> = [];
		const relatedItems: RelatedMedia[] = [];
		for (const media of page.media ?? []) {
			if (!media) {
				continue;
			}
			const row = toAnimeRow(media, titleLanguage);
			const related = toRelatedMedia(media, titleLanguage);
			relatedItems.push(...related);
			patches.push({
				id: row.id,
				episodes: row.episodes,
				airingStatus: row.airingStatus,
				lastAiredEpisode: row.lastAiredEpisode,
				nextAiringAt: row.nextAiringAt,
				endDate: row.endDate,
				related: JSON.stringify(related),
				staleAt,
			});
		}
		if (patches.length === 0) {
			continue;
		}
		db.transaction((tx) => {
			for (const patch of patches) {
				const { id, ...set } = patch;
				tx.update(anime).set(set).where(eq(anime.id, id)).run();
			}
		});
		await upsertRelatedCatalog(db, relatedItems);
		wrote += patches.length;
	}
	return wrote;
}

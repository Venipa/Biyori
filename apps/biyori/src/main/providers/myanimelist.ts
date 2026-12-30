import { count, eq } from "drizzle-orm";
import { estimateLastAired, nextBroadcastAt } from "../../lib/aired-estimate";
import { isAnimeStale } from "../../lib/anime-stale";
import { parseStoredTitles } from "../../lib/anime-titles";
import { changedSince } from "../../lib/list-sync-delta";
import { withMediaCardTitle } from "../anilist/map";
import { deleteStaleListEntries, queuedAnimeIds } from "../anilist/sync";
import type { DatabaseClient } from "../db";
import { anime, listEntry } from "../db/schema";
import { MalApiError, malRequest } from "../mal/client";
import {
	MAL_ANIME_FIELDS,
	MAL_MANGA_FIELDS,
	MAL_RELATED_FIELDS,
	type MalAnimeNode,
	malAnimeNodeSchema,
	malListEntryRow,
	malListPageSchema,
	malListStatusSchema,
	malMangaNodeSchema,
	malPatchForm,
	malUserSchema,
	toMalAnimeRow,
	toMalBook,
	toMalCard,
	toMalRelated,
	toMalStatus,
} from "../mal/map";
import { readMalAuth, withMalToken, writeMalAuth } from "../mal/store";
import { loadAppSettings } from "../settings";
import { insertRelatedStubs, listedAiringRows, upsertAnimeRow } from "./anime-rows";
import { cachedBookBody } from "./book-cache";
import type { ListProvider } from "./types";

const STATUS_FIELDS = "{status,score,num_episodes_watched,is_rewatching,start_date,finish_date,num_times_rewatched,comments,updated_at}";
const LIST_FIELDS = `${MAL_ANIME_FIELDS},list_status${STATUS_FIELDS}`;
const SEARCH_LIMIT = 30;
const SEASON_LIMIT = 100;
const MAL_SEASON: Record<string, string> = { WINTER: "winter", SPRING: "spring", SUMMER: "summer", FALL: "fall" };

function get(path: string, signal?: AbortSignal): Promise<unknown> {
	return withMalToken((token) => malRequest({ path, token, signal }));
}

async function* pages(first: string, signal?: AbortSignal): AsyncGenerator<MalAnimeNode[]> {
	let next: string | undefined = first;
	while (next) {
		const body = (await get(next, signal)) as { data?: { node: unknown }[]; paging?: { next?: string } };
		yield (body.data ?? []).map((item) => malAnimeNodeSchema.parse(item.node));
		next = body.paging?.next;
	}
}

/**
 * Upserts list pages (queued local edits win); returns the anime ids seen.
 * With a cut-off (unix seconds) the list must be sorted newest change first, and paging stops at the first older entry.
 */
async function importPages(
	db: DatabaseClient,
	first: string,
	cutoff: number | null,
	options: { signal?: AbortSignal; onProgress?: (processed: number, wrote: number) => void },
): Promise<number[]> {
	const { titleLanguage } = loadAppSettings();
	const keep: number[] = [];
	let next: string | undefined = first;
	while (next) {
		const page = malListPageSchema.parse(await get(next, options.signal));
		// read per page: an edit queued while earlier pages loaded must win over this page
		const queued = queuedAnimeIds(db);
		const dated = page.data.map((item) => ({ ...item, updatedAt: item.list_status.updated_at ? Date.parse(item.list_status.updated_at) / 1000 : null }));
		const items = cutoff == null ? dated : changedSince(dated, cutoff);
		db.transaction((tx) => {
			for (const item of items) {
				upsertAnimeRow(tx, toMalAnimeRow(item.node, titleLanguage));
				if (!queued.has(item.node.id)) {
					const entry = malListEntryRow(item.node.id, item.list_status);
					tx.insert(listEntry).values(entry).onConflictDoUpdate({ target: listEntry.animeId, set: entry }).run();
				}
				keep.push(item.node.id);
			}
		});
		options.onProgress?.(keep.length, items.length);
		next = items.length < page.data.length ? undefined : page.paging?.next;
	}
	return keep;
}

async function saveStatus(animeId: number, form: Record<string, string>) {
	const body = await withMalToken((token) => malRequest({ path: `/anime/${animeId}/my_list_status`, token, method: "PATCH", form }));
	return malListEntryRow(animeId, malListStatusSchema.parse(body));
}

export const myAnimeListProvider: ListProvider = {
	service: "myanimelist",
	relationsColumn: 0,
	isConnected: () => readMalAuth() != null,
	async refreshProfile(signal) {
		const auth = readMalAuth();
		if (!auth) {
			throw new Error("MyAnimeList is not connected");
		}
		const user = malUserSchema.parse(await get("/users/@me?fields=picture", signal));
		writeMalAuth({ ...(readMalAuth() ?? auth), username: user.name, avatarUrl: user.picture ?? "" });
	},
	async importList(db, options) {
		const keep = await importPages(db, `/users/@me/animelist?fields=${encodeURIComponent(LIST_FIELDS)}&limit=1000&nsfw=true`, null, options);
		deleteStaleListEntries(db, keep);
		return keep.length;
	},
	async importChanges(db, since, options) {
		await importPages(db, `/users/@me/animelist?fields=${encodeURIComponent(LIST_FIELDS)}&limit=100&nsfw=true&sort=list_updated_at`, Date.parse(since) / 1000, options);
		return db.select({ total: count() }).from(listEntry).get()?.total ?? 0;
	},
	async saveEntry(animeId, changes, entry) {
		const form = malPatchForm(changes);
		if (Object.keys(form).length > 0) {
			return saveStatus(animeId, form);
		}
		// only a cleared date, which malPatchForm leaves out: read the entry instead of writing local values over it
		const node = (await get(`/anime/${animeId}?fields=${encodeURIComponent(`my_list_status${STATUS_FIELDS}`)}`)) as { my_list_status?: unknown };
		return node.my_list_status ? malListEntryRow(animeId, malListStatusSchema.parse(node.my_list_status)) : saveStatus(animeId, malPatchForm(entry));
	},
	async addEntry(db, animeId, status) {
		await myAnimeListProvider.ensureAnime(db, animeId);
		const entry = await saveStatus(animeId, { status: toMalStatus(status) });
		db.insert(listEntry).values(entry).onConflictDoUpdate({ target: listEntry.animeId, set: entry }).run();
	},
	async deleteEntry(animeId) {
		try {
			await withMalToken((token) => malRequest({ path: `/anime/${animeId}/my_list_status`, token, method: "DELETE" }));
		} catch (error) {
			if (!(error instanceof MalApiError && error.status === 404)) {
				throw error;
			}
		}
	},
	async ensureAnime(db, id, signal) {
		const existing = db.select({ titles: anime.titles, staleAt: anime.staleAt }).from(anime).where(eq(anime.id, id)).get();
		if (existing && parseStoredTitles(existing.titles) && !isAnimeStale(existing.staleAt)) {
			return { id };
		}
		const node = malAnimeNodeSchema.parse(await get(`/anime/${id}?fields=${MAL_ANIME_FIELDS},${MAL_RELATED_FIELDS}`, signal));
		const { titleLanguage } = loadAppSettings();
		const related = toMalRelated(node, titleLanguage);
		upsertAnimeRow(db, { ...toMalAnimeRow(node, titleLanguage), related: JSON.stringify(related), staleAt: new Date().toISOString() });
		insertRelatedStubs(db, related);
		return { id };
	},
	async bookById(db, id, signal) {
		const node = await cachedBookBody(db, `mal-manga:${id}`, malMangaNodeSchema, () => get(`/manga/${id}?fields=${MAL_MANGA_FIELDS}`, signal));
		return toMalBook(node, loadAppSettings().titleLanguage);
	},
	async search(query, page) {
		const { titleLanguage } = loadAppSettings();
		const offset = (page - 1) * SEARCH_LIMIT;
		const body = (await get(`/anime?q=${encodeURIComponent(query)}&limit=${SEARCH_LIMIT}&offset=${offset}&nsfw=true&fields=${MAL_ANIME_FIELDS}`)) as {
			data?: { node: unknown }[];
			paging?: { next?: string };
		};
		const items = (body.data ?? []).map((item) => withMediaCardTitle(toMalCard(malAnimeNodeSchema.parse(item.node)), titleLanguage));
		return { items, hasNextPage: Boolean(body.paging?.next) };
	},
	async seasonItems(season, year, signal) {
		const items: ReturnType<typeof toMalCard>[] = [];
		for await (const nodes of pages(`/anime/season/${year}/${MAL_SEASON[season]}?limit=${SEASON_LIMIT}&nsfw=true&fields=${MAL_ANIME_FIELDS}`, signal)) {
			items.push(...nodes.map(toMalCard));
		}
		return items;
	},
	/** No network: MAL has no air times, so they follow from the stored weekly slot and start date. */
	async refreshAiring(db) {
		const now = Date.now();
		let wrote = 0;
		db.transaction((tx) => {
			for (const row of listedAiringRows(tx)) {
				const nextAiringAt = row.airingStatus === "Currently airing" ? nextBroadcastAt(row.broadcast, row.endDate, now) : null;
				const lastAiredEpisode = estimateLastAired({ airingStatus: row.airingStatus, episodes: row.episodes, startDate: row.startDate, endDate: row.endDate, nextAiringAt, now });
				tx.update(anime).set({ nextAiringAt, lastAiredEpisode }).where(eq(anime.id, row.id)).run();
				wrote += 1;
			}
		});
		return wrote;
	},
};

import { count, eq } from "drizzle-orm";
import { isAnimeStale } from "../../lib/anime-stale";
import { parseStoredTitles } from "../../lib/anime-titles";
import { saveServicePrefs } from "../accounts/service-prefs";
import { withMediaCardTitle } from "../anilist/map";
import { deleteStaleListEntries, queuedAnimeIds } from "../anilist/sync";
import type { DatabaseClient } from "../db";
import { anime, listEntry } from "../db/schema";
import type { ListEntryInsert } from "../db/types";
import { KitsuApiError, kitsuRequest } from "../kitsu/client";
import {
	docList,
	KITSU_ANIME_FIELDS,
	KITSU_ENTRY_FIELDS,
	KITSU_MANGA_FIELDS,
	KITSU_SELF_PATH,
	type KitsuDoc,
	kitsuDocSchema,
	kitsuEntryAnimeId,
	kitsuEntryAttributes,
	kitsuListEntryRow,
	parseKitsuEntry,
	toKitsuAnime,
	toKitsuAnimeRow,
	toKitsuBook,
	toKitsuCard,
	toKitsuRelated,
	toKitsuStatus,
	toKitsuUser,
} from "../kitsu/map";
import { readKitsuAuth, withKitsuToken, writeKitsuAuth } from "../kitsu/store";
import { loadAppSettings } from "../settings";
import { insertRelatedStubs, listedAiringRows, upsertAnimeRow } from "./anime-rows";
import { cachedBookBody } from "./book-cache";
import type { ListProvider } from "./types";

const PAGE_LIMIT = 20;
const LIST_LIMIT = 500;
/** `mappings` carry the title's MyAnimeList and AniList ids; every query with these fields also includes them */
const ANIME_FIELDS = `fields[anime]=${KITSU_ANIME_FIELDS},mappings&fields[mappings]=externalSite,externalId`;
const DETAIL_QUERY = `fields[anime]=${KITSU_ANIME_FIELDS},categories,mediaRelationships,mappings&include=categories,mediaRelationships.destination,mappings&fields[mappings]=externalSite,externalId&fields[categories]=title&fields[mediaRelationships]=role,destination&fields[manga]=canonicalTitle,titles,posterImage,subtype,chapterCount`;
const BOOK_QUERY = `fields[manga]=${KITSU_MANGA_FIELDS},categories,mediaRelationships&include=categories,mediaRelationships.destination&fields[categories]=title&fields[mediaRelationships]=role,destination&fields[anime]=canonicalTitle,titles,posterImage,subtype,episodeCount`;

type EntryAttributes = Partial<ReturnType<typeof kitsuEntryAttributes>>;

/** Catalog reads work signed out; with a token the account's NSFW setting applies. */
async function get(path: string, signal?: AbortSignal): Promise<KitsuDoc> {
	const body = readKitsuAuth() ? await withKitsuToken((token) => kitsuRequest({ path, token, signal })) : await kitsuRequest({ path, signal });
	return kitsuDocSchema.parse(body);
}

function send(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<unknown> {
	return withKitsuToken((token) => kitsuRequest({ path, token, method, body }));
}

function requireUserId(): number {
	const auth = readKitsuAuth();
	if (!auth) {
		throw new KitsuApiError("Kitsu is not connected", 401);
	}
	return auth.userId;
}

async function* pages(first: string, signal?: AbortSignal): AsyncGenerator<KitsuDoc> {
	let next: string | null | undefined = first;
	while (next) {
		const doc = await get(next, signal);
		yield doc;
		next = doc.links?.next;
	}
}

async function findEntryId(animeId: number): Promise<string | null> {
	const doc = await get(`/library-entries?filter[userId]=${requireUserId()}&filter[animeId]=${animeId}&fields[libraryEntries]=status`);
	return docList(doc)[0]?.id ?? null;
}

function entryRow(animeId: number, body: unknown): ListEntryInsert & { animeId: number } {
	const resource = docList(kitsuDocSchema.parse(body))[0];
	if (!resource) {
		throw new KitsuApiError("Kitsu returned no library entry", 0);
	}
	return kitsuListEntryRow(animeId, resource.id, parseKitsuEntry(resource));
}

async function patchEntry(animeId: number, entryId: string, attributes: EntryAttributes) {
	return entryRow(animeId, await send(`/library-entries/${entryId}`, "PATCH", { data: { id: entryId, type: "libraryEntries", attributes } }));
}

async function createEntry(animeId: number, attributes: EntryAttributes, changes: EntryAttributes) {
	const user = { data: { type: "users", id: String(requireUserId()) } };
	try {
		return entryRow(
			animeId,
			await send("/library-entries", "POST", {
				data: { type: "libraryEntries", attributes, relationships: { anime: { data: { type: "anime", id: String(animeId) } }, user } },
			}),
		);
	} catch (error) {
		// already listed (added on the website since the last import): update that entry
		const entryId = error instanceof KitsuApiError && error.status === 422 ? await findEntryId(animeId) : null;
		if (!entryId) {
			throw error;
		}
		return patchEntry(animeId, entryId, changes);
	}
}

/** PATCH the known entry with the changes; when it is gone or unknown, look it up, else create it whole. */
async function saveAttributes(animeId: number, remoteEntryId: number | null, attributes: EntryAttributes, changes = attributes) {
	if (remoteEntryId != null) {
		try {
			return await patchEntry(animeId, String(remoteEntryId), changes);
		} catch (error) {
			if (!(error instanceof KitsuApiError && error.status === 404)) {
				throw error;
			}
		}
	}
	const entryId = await findEntryId(animeId);
	return entryId ? patchEntry(animeId, entryId, changes) : createEntry(animeId, attributes, changes);
}

function listPath(): string {
	return `/library-entries?filter[userId]=${requireUserId()}&filter[kind]=anime&include=anime.mappings&fields[libraryEntries]=${KITSU_ENTRY_FIELDS}&${ANIME_FIELDS}&page[limit]=${LIST_LIMIT}`;
}

/** Upserts every listed entry (queued local edits win); returns the anime ids seen. */
async function importPages(db: DatabaseClient, first: string, options: { signal?: AbortSignal; onProgress?: (processed: number, wrote: number) => void }): Promise<number[]> {
	const { titleLanguage } = loadAppSettings();
	const keep: number[] = [];
	for await (const doc of pages(first, options.signal)) {
		const entries = docList(doc);
		// read per page: an edit queued while earlier pages loaded must win over this page
		const queued = queuedAnimeIds(db);
		const includedById = new Map((doc.included ?? []).filter((item) => item.type === "anime").map((item) => [Number(item.id), item]));
		db.transaction((tx) => {
			for (const resource of entries) {
				const animeId = kitsuEntryAnimeId(resource);
				const included = animeId == null ? undefined : includedById.get(animeId);
				if (animeId == null) {
					continue;
				}
				if (!included) {
					// still listed: keep the local row away from the stale-delete
					keep.push(animeId);
					continue;
				}
				// the list call has no genres: keep the ones a detail load stored
				const { genres: _genres, ...row } = toKitsuAnimeRow(toKitsuAnime(included, doc.included), titleLanguage);
				upsertAnimeRow(tx, row);
				if (!queued.has(animeId)) {
					const entry = kitsuListEntryRow(animeId, resource.id, parseKitsuEntry(resource));
					tx.insert(listEntry).values(entry).onConflictDoUpdate({ target: listEntry.animeId, set: entry }).run();
				}
				keep.push(animeId);
			}
		});
		options.onProgress?.(keep.length, entries.length);
	}
	return keep;
}

export const kitsuProvider: ListProvider = {
	service: "kitsu",
	relationsColumn: 1,
	isConnected: () => readKitsuAuth() != null,
	async refreshProfile(signal) {
		const auth = readKitsuAuth();
		if (!auth) {
			throw new Error("Kitsu is not connected");
		}
		const self = docList(await get(KITSU_SELF_PATH, signal))[0];
		if (!self) {
			throw new KitsuApiError("Kitsu did not return the signed-in user", 401);
		}
		const user = toKitsuUser(self);
		writeKitsuAuth({ ...(readKitsuAuth() ?? auth), username: user.name, avatarUrl: user.avatarUrl, bannerUrl: user.bannerUrl });
		saveServicePrefs({ service: "kitsu", id: user.id }, user.prefs);
	},
	async importList(db, options) {
		const keep = await importPages(db, listPath(), options);
		deleteStaleListEntries(db, keep);
		return keep.length;
	},
	async importChanges(db, since, options) {
		await importPages(db, `${listPath()}&filter[since]=${encodeURIComponent(since)}`, options);
		return db.select({ total: count() }).from(listEntry).get()?.total ?? 0;
	},
	saveEntry: (animeId, changes, entry) => saveAttributes(animeId, entry.remoteEntryId, kitsuEntryAttributes(entry), kitsuEntryAttributes(changes)),
	async addEntry(db, animeId, status) {
		await kitsuProvider.ensureAnime(db, animeId);
		const entry = await saveAttributes(animeId, null, { status: toKitsuStatus(status, false) });
		db.insert(listEntry).values(entry).onConflictDoUpdate({ target: listEntry.animeId, set: entry }).run();
	},
	async deleteEntry(animeId, remoteEntryId) {
		const entryId = remoteEntryId != null ? String(remoteEntryId) : await findEntryId(animeId);
		if (!entryId) {
			return;
		}
		try {
			await send(`/library-entries/${entryId}`, "DELETE");
		} catch (error) {
			if (!(error instanceof KitsuApiError && error.status === 404)) {
				throw error;
			}
			// the stored id can be stale (removed and re-added on the site): look the entry up by title once
			if (remoteEntryId != null) {
				await kitsuProvider.deleteEntry(animeId, null);
			}
		}
	},
	async ensureAnime(db, id, signal) {
		const existing = db.select({ titles: anime.titles, staleAt: anime.staleAt }).from(anime).where(eq(anime.id, id)).get();
		if (existing && parseStoredTitles(existing.titles) && !isAnimeStale(existing.staleAt)) {
			return { id };
		}
		const doc = await get(`/anime/${id}?${DETAIL_QUERY}`, signal);
		const resource = docList(doc)[0];
		if (!resource) {
			throw new KitsuApiError("Kitsu returned no anime", 404);
		}
		const { titleLanguage } = loadAppSettings();
		const related = toKitsuRelated(resource, doc.included, titleLanguage);
		upsertAnimeRow(db, {
			...toKitsuAnimeRow(toKitsuAnime(resource, doc.included), titleLanguage),
			related: JSON.stringify(related),
			staleAt: new Date().toISOString(),
		});
		insertRelatedStubs(db, related);
		return { id };
	},
	async bookById(db, id, signal) {
		const doc = await cachedBookBody(db, `kitsu-manga:${id}`, kitsuDocSchema, () => get(`/manga/${id}?${BOOK_QUERY}`, signal));
		const resource = docList(doc)[0];
		if (!resource) {
			throw new KitsuApiError("Kitsu returned no manga", 404);
		}
		return toKitsuBook(resource, doc.included, loadAppSettings().titleLanguage);
	},
	async search(query, page) {
		const { titleLanguage } = loadAppSettings();
		const doc = await get(`/anime?filter[text]=${encodeURIComponent(query)}&page[limit]=${PAGE_LIMIT}&page[offset]=${(page - 1) * PAGE_LIMIT}&include=mappings&${ANIME_FIELDS}`);
		const items = docList(doc).map((resource) => withMediaCardTitle(toKitsuCard(toKitsuAnime(resource, doc.included)), titleLanguage));
		return { items, hasNextPage: Boolean(doc.links?.next) };
	},
	async seasonItems(season, year, signal) {
		const items: ReturnType<typeof toKitsuCard>[] = [];
		for await (const doc of pages(`/anime?filter[season]=${season.toLowerCase()}&filter[seasonYear]=${year}&page[limit]=${PAGE_LIMIT}&include=mappings&${ANIME_FIELDS}`, signal)) {
			// the grid is keyed by the requested season, whatever the start date says
			items.push(...docList(doc).map((resource) => ({ ...toKitsuCard(toKitsuAnime(resource, doc.included)), season, seasonYear: year })));
		}
		return items;
	},
	/** Re-fetches only listed shows still airing, so air times stay current between full imports (delta syncs skip entries you did not change). */
	async refreshAiring(db, signal) {
		const ids = listedAiringRows(db).map((row) => row.id);
		const { titleLanguage } = loadAppSettings();
		let wrote = 0;
		for (let start = 0; start < ids.length; start += PAGE_LIMIT) {
			const part = ids.slice(start, start + PAGE_LIMIT);
			const doc = await get(`/anime?filter[id]=${part.join(",")}&page[limit]=${PAGE_LIMIT}&include=mappings&${ANIME_FIELDS}`, signal);
			db.transaction((tx) => {
				for (const resource of docList(doc)) {
					// the list call has no genres: keep the ones a detail load stored
					const { genres: _genres, ...row } = toKitsuAnimeRow(toKitsuAnime(resource, doc.included), titleLanguage);
					upsertAnimeRow(tx, row);
					wrote += 1;
				}
			});
		}
		return wrote;
	},
};

import type { AiringEpisode } from "../../lib/schemas/airing-episode";
import type { AnilistMediaCard } from "../../lib/schemas/anilist-media-card";
import type { RelatedMedia } from "../../lib/schemas/related-media";
import type { AnilistSeasonName, SeasonItemCached } from "../../lib/schemas/seasons";
import type { ListStatus } from "../../shared/list";
import type { DatabaseClient } from "../db";
import type { AnimeInsert, ListEntryInsert } from "../db/types";
import type { AccountService } from "../stores";

/** Full desired state of one list entry; score is on the app's 0-100 scale, providers convert it. */
export type EntryPatch = {
	status: ListStatus;
	rewatching: boolean;
	progress: number;
	score: number | null;
	timesRewatched: number;
	notes: string;
	dateStarted: string | null;
	dateCompleted: string | null;
	/** the service's own entry id when known (from the last import or save) */
	remoteEntryId: number | null;
};

/** Only the edited fields: this device's other values can be older than the service's. status and rewatching come together (one value on AniList). */
export type EntryChanges = Partial<Omit<EntryPatch, "remoteEntryId">>;

/** A manga or novel from the active service, already in the anime row's shape (airingStatus holds the publishing status, season the start year). */
export type BookResult = { row: AnimeInsert & { id: number }; related: RelatedMedia[]; chapters: number; volumes: number };

/**
 * One list service. Fills the unified schema from its own API so a service's DB
 * never depends on another provider's data or rate limits.
 */
export interface ListProvider {
	readonly service: AccountService;
	/** column of erengy/anime-relations ids (mal|kitsu|anilist) matching this service's ids */
	readonly relationsColumn: number;
	isConnected(): boolean;
	/** Refreshes the stored profile (name, avatar, score format). */
	refreshProfile(signal?: AbortSignal): Promise<void>;
	importList(db: DatabaseClient, options: { signal?: AbortSignal; onProgress?: (processed: number, wrote: number) => void }): Promise<number>;
	/** Sends `changes`; `entry` is the whole local entry, for a service that has to create it. */
	saveEntry(animeId: number, changes: EntryChanges, entry: EntryPatch): Promise<ListEntryInsert>;
	addEntry(db: DatabaseClient, animeId: number, status: ListStatus): Promise<void>;
	/** Removes the entry on the remote list; already-removed counts as success. */
	deleteEntry(animeId: number, remoteEntryId: number | null): Promise<void>;
	ensureAnime(db: DatabaseClient, id: number, signal?: AbortSignal): Promise<{ id: number }>;
	/** Read-only manga/novel page data; ids are this service's own manga ids (the ones its related lists carry). */
	bookById(db: DatabaseClient, id: number, signal?: AbortSignal): Promise<BookResult>;
	search(query: string, page: number): Promise<{ items: AnilistMediaCard[]; hasNextPage: boolean }>;
	seasonItems(season: AnilistSeasonName, year: number, signal?: AbortSignal): Promise<SeasonItemCached[]>;
	/** Imports only entries changed since `since` (deletions need a full import); returns the list size. Providers without it always import in full. */
	importChanges?(db: DatabaseClient, since: string, options: { signal?: AbortSignal; onProgress?: (processed: number, wrote: number) => void }): Promise<number>;
	/** Updates the next air time of listed titles (MAL's is an estimate). */
	refreshAiring?(db: DatabaseClient, signal?: AbortSignal): Promise<number>;
	/** Exact air time of every episode in a range; only services that publish one have it, and only they get the calendar. */
	airingSchedule?(db: DatabaseClient, range: { from: Date; to: Date }, signal?: AbortSignal): Promise<AiringEpisode[]>;
}

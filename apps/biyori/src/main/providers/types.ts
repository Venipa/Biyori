import type { AnilistMediaCard } from "../../lib/schemas/anilist-media-card";
import type { AnilistSeasonName, SeasonItemCached } from "../../lib/schemas/seasons";
import type { ListStatus } from "../../shared/list";
import type { DatabaseClient } from "../db";
import type { ListEntryInsert } from "../db/types";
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
	saveEntry(animeId: number, patch: EntryPatch): Promise<ListEntryInsert>;
	addEntry(db: DatabaseClient, animeId: number, status: ListStatus): Promise<void>;
	/** Removes the entry on the remote list; already-removed counts as success. */
	deleteEntry(animeId: number, remoteEntryId: number | null): Promise<void>;
	ensureAnime(db: DatabaseClient, id: number, signal?: AbortSignal): Promise<{ id: number }>;
	search(query: string, page: number): Promise<{ items: AnilistMediaCard[]; hasNextPage: boolean }>;
	seasonItems(season: AnilistSeasonName, year: number, signal?: AbortSignal): Promise<SeasonItemCached[]>;
	/** Imports only entries changed since `since` (deletions need a full import); returns the list size. Providers without it always import in full. */
	importChanges?(db: DatabaseClient, since: string, options: { signal?: AbortSignal; onProgress?: (processed: number, wrote: number) => void }): Promise<number>;
	/** Exact airing times; providers without them omit this. */
	refreshAiring?(db: DatabaseClient, signal?: AbortSignal): Promise<number>;
}

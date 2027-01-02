import { t } from "@biyori/translations/i18n";
import { TRPCError } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { and, count, desc, eq, gt, gte, inArray, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { parseStoredTitles, type StoredAnimeTitles, titlesFromFallback } from "../../lib/anime-titles";
import { folderPathExists, normalizeFolderPath } from "../../lib/folder-path";
import { formatHistoryStamp, parseHistoryStamp } from "../../lib/history-stamp";
import { HISTORY_CHANGE_TYPES, type HistoryChangeType } from "../../lib/history-timeline";
import { LIBRARY_KINDS } from "../../lib/library-kind";
import { parseJsonArray } from "../../lib/parse-json-array";
import { airingRangeSchema } from "../../lib/schemas/airing-episode";
import { settingsFormPatchSchema } from "../../lib/schemas/app-settings";
import { cacheKindsSchema } from "../../lib/schemas/cache-kind";
import { folderRuleInputSchema, folderRuleUpdateSchema } from "../../lib/schemas/folder-rule";
import { parseHistoryChanges } from "../../lib/schemas/history-changes";
import { parseRelatedMedia, type RelatedMedia } from "../../lib/schemas/related-media";
import { listStatusSchema } from "../../shared/list";
import { completeActivity, dismissActivity, getActivitySnapshot, subscribeActivity } from "../activity";
import { clearImportCursor } from "../anilist/activity-import";
import { getHistoryImportStatus, importFullHistory, startHistoryImport } from "../anilist/activity-sync";
import { displayTitleFromRow } from "../anilist/map";
import { clearCacheKinds, loadCacheSummary } from "../cache";
import type { SelectDatabase } from "../db";
import { openServiceDatabaseReadonly } from "../db";
import { anime, episodeFile, history, listEntry, syncQueue } from "../db/schema";
import type { Anime } from "../db/types";
import { activeService, serviceDatabasePath } from "../lib/app-paths";
import { isPathInsideAny } from "../lib/open-guard";
import { getAppNotice, subscribeAppNotice } from "../notice";
import { activeProvider } from "../providers";
import type { BookResult } from "../providers/types";
import { loadAppSettings, loadSettingsFormValues, patchAppSettings, patchSettingsForm, subscribeFilters, subscribeSettings } from "../settings";
import { discordConnectionState } from "../share/discord";
import { startupSnapshot, subscribeStartup } from "../startup-status";
import { loadStatistics } from "../statistics";
import type { AccountService } from "../stores";
import { requestAniListSync } from "../sync";
import {
	applyTorrentView,
	checkTorrents,
	discardAnimeFilter,
	discardTorrent,
	discardTorrents,
	downloadSelectedTorrents,
	downloadTorrent,
	forgetArchivedTorrents,
	getTorrentItems,
	getTorrentPollStatus,
	preferFansubFilter,
	searchTorrents,
	subscribeTorrentItems,
	subscribeTorrentPollStatus,
} from "../torrents";
import { PLAYER_CONNECTIONS, playedPercent, readConnection } from "../track/connections";
import { hanaVersion } from "../track/hana-client";
import { historyAccount, ownHistory } from "../track/history-account";
import {
	addFolderRule,
	assignFile,
	assignFolder,
	changeAnimeFolder,
	clearFileMatch,
	clearFolder,
	listEpisodeFiles,
	listEpisodes,
	listFolderFiles,
	listRootFolders,
	loadLibrarySummary,
	playEpisode,
	playNext,
	playRandom,
	removeFolderOwner,
	removeFolderRule,
	rescanFilesOf,
	scanAvailableEpisodes,
	scanLibrary,
	scanLibraryPaths,
	setFileIgnored,
	setLibraryKind,
	subscribeLibraryIndex,
	unignoreFolder,
	updateFolderRule,
} from "../track/library";
import { ensureHanaStore, loadCandidates, suggestTitles } from "../track/match";
import { removeListEntry } from "../track/off-list";
import { countQueued, subscribeHistoryFlush } from "../track/queue";
import { skipCurrentSection, skipStatus } from "../track/skip";
import { chooseNowPlayingMatch, confirmPendingUpdate, getNowPlayingSnapshot, nowPlayingObservable, rematchPlaying, skipPendingUpdate } from "../track/tracker";
import { t as trpc } from "../trpc";
import { accountRouter } from "./account";
import { catalogRouter, mapAnilistError } from "./catalog";
import { communityRouter } from "./community";
import { coversRouter } from "./covers";
import { desktopRouter } from "./desktop";
import { entityRouter } from "./entity";
import { recapRouter } from "./recap";
import { updaterRouter } from "./updater";

type AnimeDetail = Omit<Anime, "durationMinutes" | "genres" | "tags" | "producers" | "titles" | "related" | "country"> & {
	genres: string[];
	tags: string[];
	producers: string[];
	titles: StoredAnimeTitles;
	related: RelatedMedia[];
	episodesWatched: number;
	score: number | null;
	status: string | null;
	started: string | null;
	completed: string | null;
	lastUpdated: string;
	timesRewatched: number;
	rewatching: boolean;
	notes: string;
	dateStarted: string | null;
	dateCompleted: string | null;
	onList: boolean;
};

/** A manga or novel in the title page's shape: read-only, so every list field is empty. */
function toBookDetail({ row, related, chapters, volumes }: BookResult): AnimeDetail & { chapters: number; volumes: number } {
	return {
		id: row.id,
		title: row.title,
		titles: parseStoredTitles(row.titles) ?? titlesFromFallback(row.title),
		userSynonyms: "",
		type: row.type,
		episodes: 0,
		averageScore: row.averageScore ?? 0,
		popularity: row.popularity ?? 0,
		isAdult: row.isAdult ?? 0,
		ratedRank: row.ratedRank ?? null,
		popularRank: row.popularRank ?? null,
		// books have no season: the start year stands in
		season: row.season,
		airingStatus: row.airingStatus,
		genres: parseJsonArray(row.genres ?? "[]"),
		tags: parseJsonArray(row.tags ?? "[]"),
		producers: parseJsonArray(row.producers ?? "[]"),
		synopsis: row.synopsis ?? "",
		folder: "",
		fansub: "",
		lastAiredEpisode: 0,
		nextAiringAt: null,
		broadcast: "",
		startDate: row.startDate ?? null,
		endDate: row.endDate ?? null,
		coverUrl: row.coverUrl ?? "",
		bannerUrl: row.bannerUrl ?? "",
		staleAt: null,
		malId: null,
		anilistId: null,
		related,
		episodesWatched: 0,
		score: null,
		status: null,
		started: null,
		completed: null,
		lastUpdated: new Date(0).toISOString(),
		timesRewatched: 0,
		rewatching: false,
		notes: "",
		dateStarted: null,
		dateCompleted: null,
		onList: false,
		chapters,
		volumes,
	};
}

async function loadAnimeDetail(db: SelectDatabase, id: number): Promise<AnimeDetail | null> {
	const language = loadAppSettings().titleLanguage;
	const rows = await db
		.select({
			id: anime.id,
			title: anime.title,
			titles: anime.titles,
			userSynonyms: anime.userSynonyms,
			type: anime.type,
			episodes: anime.episodes,
			averageScore: anime.averageScore,
			popularity: anime.popularity,
			isAdult: anime.isAdult,
			ratedRank: anime.ratedRank,
			popularRank: anime.popularRank,
			season: anime.season,
			airingStatus: anime.airingStatus,
			genres: anime.genres,
			tags: anime.tags,
			producers: anime.producers,
			synopsis: anime.synopsis,
			folder: anime.folder,
			fansub: anime.fansub,
			lastAiredEpisode: anime.lastAiredEpisode,
			nextAiringAt: anime.nextAiringAt,
			broadcast: anime.broadcast,
			startDate: anime.startDate,
			endDate: anime.endDate,
			coverUrl: anime.coverUrl,
			bannerUrl: anime.bannerUrl,
			staleAt: anime.staleAt,
			related: anime.related,
			malId: anime.malId,
			anilistId: anime.anilistId,
			episodesWatched: listEntry.episodesWatched,
			score: listEntry.score,
			status: listEntry.status,
			started: listEntry.started,
			completed: listEntry.completed,
			lastUpdated: listEntry.lastUpdated,
			timesRewatched: listEntry.timesRewatched,
			rewatching: listEntry.rewatching,
			notes: listEntry.notes,
			dateStarted: listEntry.dateStarted,
			dateCompleted: listEntry.dateCompleted,
		})
		.from(anime)
		.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
		.where(eq(anime.id, id))
		.limit(1);

	const row = rows[0];
	if (!row) {
		return null;
	}

	const onList = row.status != null;
	const titles = parseStoredTitles(row.titles) ?? titlesFromFallback(row.title);

	return {
		...row,
		title: displayTitleFromRow(row.title, row.titles, language),
		titles,
		genres: parseJsonArray(row.genres),
		tags: parseJsonArray(row.tags),
		producers: parseJsonArray(row.producers),
		related: parseRelatedMedia(row.related),
		episodesWatched: row.episodesWatched ?? 0,
		score: row.score,
		status: row.status,
		started: row.started,
		completed: row.completed,
		lastUpdated: row.lastUpdated ?? new Date(0).toISOString(),
		timesRewatched: row.timesRewatched ?? 0,
		rewatching: row.rewatching === 1,
		notes: row.notes ?? "",
		dateStarted: row.dateStarted,
		dateCompleted: row.dateCompleted,
		onList,
	};
}

/** One pass over the episode files: episodes per anime, and when each was first seen. */
async function libraryEpisodes(db: SelectDatabase): Promise<{ byAnime: Map<number, number[]>; seenAt: Map<number, Record<string, string>> }> {
	const episodeRows = await db.select({ animeId: episodeFile.animeId, episode: episodeFile.episode, createdAt: episodeFile.createdAt }).from(episodeFile);
	const episodesById = new Map<number, Set<number>>();
	const seenAt = new Map<number, Record<string, string>>();
	for (const file of episodeRows) {
		const episodes = episodesById.get(file.animeId);
		if (episodes) {
			episodes.add(file.episode);
		} else {
			episodesById.set(file.animeId, new Set([file.episode]));
		}
		const seen = seenAt.get(file.animeId) ?? {};
		const key = String(file.episode);
		const current = seen[key];
		if (!current || file.createdAt < current) {
			seen[key] = file.createdAt;
		}
		seenAt.set(file.animeId, seen);
	}
	return { byAnime: new Map([...episodesById].map(([id, episodes]) => [id, [...episodes]])), seenAt };
}

/** Rows having any of `types` (none = all). Rows from before `changes` existed (`{}`) count as episode updates. */
function historyTypeFilter(types: readonly HistoryChangeType[]) {
	if (types.length === 0) {
		return undefined;
	}
	return or(
		...types.map((type) => {
			// json_type is NULL only for a missing key, so "score removed" (null) still matches
			const has = sql`json_type(${history.changes}, ${`$.${type}`}) is not null`;
			return type === "episode" ? or(has, eq(history.changes, "{}")) : has;
		}),
	);
}

export const appRouter = trpc.router({
	about: trpc.procedure.query(() => ({
		hanaVersion,
		electronVersion: process.versions.electron,
		os: `${process.platform} ${process.arch} ${process.getSystemVersion()}`,
	})),
	anime: trpc.router({
		list: trpc.procedure.input(z.object({ status: listStatusSchema.optional() })).query(async ({ ctx, input }) => {
			const language = loadAppSettings().titleLanguage;
			const rows = await ctx.db
				.select({
					id: anime.id,
					title: anime.title,
					titles: anime.titles,
					userSynonyms: anime.userSynonyms,
					type: anime.type,
					episodes: anime.episodes,
					averageScore: anime.averageScore,
					popularity: anime.popularity,
					isAdult: anime.isAdult,
					country: anime.country,
					popularRank: anime.popularRank,
					season: anime.season,
					airingStatus: anime.airingStatus,
					genres: anime.genres,
					tags: anime.tags,
					episodesWatched: listEntry.episodesWatched,
					score: listEntry.score,
					started: listEntry.started,
					completed: listEntry.completed,
					lastUpdated: listEntry.lastUpdated,
					status: listEntry.status,
					notes: listEntry.notes,
					folder: anime.folder,
					coverUrl: anime.coverUrl,
					fansub: anime.fansub,
					lastAiredEpisode: anime.lastAiredEpisode,
					nextAiringAt: anime.nextAiringAt,
					endDate: anime.endDate,
					malId: anime.malId,
					anilistId: anime.anilistId,
				})
				.from(listEntry)
				.innerJoin(anime, eq(listEntry.animeId, anime.id))
				.where(input.status ? eq(listEntry.status, input.status) : undefined)
				.orderBy(desc(listEntry.lastUpdated));

			const { byAnime: libraryById } = await libraryEpisodes(ctx.db);

			return rows.map((row) => {
				const libraryEpisodes = libraryById.get(row.id) ?? [];
				const { titles, ...rest } = row;
				return {
					...rest,
					isAdult: rest.isAdult === 1,
					title: displayTitleFromRow(rest.title, titles, language),
					titles: parseStoredTitles(titles) ?? titlesFromFallback(rest.title),
					libraryEpisodes,
					availableEpisode: libraryEpisodes.length > 0 ? Math.max(...libraryEpisodes) : 0,
				};
			});
		}),
		tagNames: trpc.procedure.query(async ({ ctx }) => {
			const rows = await ctx.db.select({ tags: anime.tags }).from(listEntry).innerJoin(anime, eq(listEntry.animeId, anime.id));
			const names = new Set<string>();
			for (const row of rows) {
				for (const tag of parseJsonArray(row.tags)) {
					const name = tag.trim();
					if (name) {
						names.add(name);
					}
				}
			}
			return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
		}),
		counts: trpc.procedure.query(async ({ ctx }) => {
			const rows = await ctx.db.select({ status: listEntry.status }).from(listEntry);
			const counts: Record<string, number> = {
				"Currently watching": 0,
				Completed: 0,
				"On hold": 0,
				Dropped: 0,
				"Plan to watch": 0,
			};
			for (const row of rows) {
				counts[row.status] = (counts[row.status] ?? 0) + 1;
			}
			return counts;
		}),
		listed: trpc.procedure.query(async ({ ctx }) => {
			const language = loadAppSettings().titleLanguage;
			const rows = await ctx.db
				.select({
					id: anime.id,
					title: anime.title,
					titles: anime.titles,
					status: listEntry.status,
					airingStatus: anime.airingStatus,
					type: anime.type,
					episodes: anime.episodes,
					episodesWatched: listEntry.episodesWatched,
					season: anime.season,
					coverUrl: anime.coverUrl,
					folder: anime.folder,
					bannerUrl: anime.bannerUrl,
					lastAiredEpisode: anime.lastAiredEpisode,
					nextAiringAt: anime.nextAiringAt,
					endDate: anime.endDate,
					malId: anime.malId,
					anilistId: anime.anilistId,
					lastUpdated: listEntry.lastUpdated,
				})
				.from(anime)
				.innerJoin(listEntry, eq(listEntry.animeId, anime.id));
			const { byAnime: libraryById, seenAt: seenById } = await libraryEpisodes(ctx.db);
			return rows.map((row) => {
				const { titles, ...rest } = row;
				return {
					...rest,
					title: displayTitleFromRow(rest.title, titles, language),
					libraryEpisodes: libraryById.get(row.id) ?? [],
					episodeSeenAt: seenById.get(row.id) ?? {},
				};
			});
		}),
		/** Empty for a service without exact air times. */
		airing: trpc.procedure.input(airingRangeSchema).query(async ({ ctx, input, signal }) => {
			try {
				return (await activeProvider().airingSchedule?.(ctx.db, input, signal)) ?? [];
			} catch (error) {
				mapAnilistError(error);
			}
		}),
		suggest: trpc.procedure.input(z.object({ q: z.string().trim().min(1) })).query(async ({ ctx, input }) => {
			const candidates = await loadCandidates(ctx.db);
			await ensureHanaStore(ctx.db);
			return suggestTitles(input.q, candidates);
		}),
		byId: trpc.procedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input }) => {
			return loadAnimeDetail(ctx.db, input.id);
		}),
		/** manga / novel page (read-only): fetched on demand, cached apart from the anime tables */
		bookById: trpc.procedure.input(z.object({ id: z.number().int() })).query(async ({ ctx, input, signal }) => {
			try {
				return toBookDetail(await activeProvider().bookById(ctx.db, input.id, signal));
			} catch (error) {
				throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : t("main.anilist.couldNotCache") });
			}
		}),
		ensure: trpc.procedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input, signal }) => {
			try {
				const { id } = await activeProvider().ensureAnime(ctx.db, input.id, signal);
				const detail = await loadAnimeDetail(ctx.db, id);
				if (!detail) {
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: t("main.anilist.cacheWriteFailed"),
					});
				}
				return detail;
			} catch (error) {
				if (error instanceof TRPCError) {
					throw error;
				}
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: error instanceof Error ? error.message : t("main.anilist.couldNotCache"),
				});
			}
		}),
		setFansub: trpc.procedure
			.input(
				z.object({
					id: z.number().int(),
					fansub: z.string(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				await ctx.db.update(anime).set({ fansub: input.fansub.trim() }).where(eq(anime.id, input.id));
				return { ok: true as const };
			}),
		setLocal: trpc.procedure
			.input(
				z.object({
					id: z.number().int(),
					folder: z.string(),
					fansub: z.string(),
					userSynonyms: z.string().optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const folder = input.folder.trim();
				const stored = (await ctx.db.select({ folder: anime.folder }).from(anime).where(eq(anime.id, input.id)).limit(1))[0]?.folder ?? "";
				if (folder !== stored) {
					changeAnimeFolder(ctx.db, input.id, stored, folder);
				}
				await ctx.db
					.update(anime)
					.set({
						folder,
						fansub: input.fansub.trim(),
						userSynonyms: (input.userSynonyms ?? "").trim(),
					})
					.where(eq(anime.id, input.id));
				return { ok: true as const };
			}),
		remove: trpc.procedure.input(z.object({ id: z.number().int() })).mutation(async ({ ctx, input }) => {
			const provider = activeProvider();
			// remote first: a local-only delete is re-imported by the next sync
			if (provider.isConnected()) {
				const entry = await ctx.db.select({ remoteEntryId: listEntry.remoteEntryId }).from(listEntry).where(eq(listEntry.animeId, input.id)).limit(1);
				await provider.deleteEntry(input.id, entry[0]?.remoteEntryId ?? null);
			}
			removeListEntry(ctx.db, input.id);
			rescanFilesOf(ctx.db, input.id);
			return { ok: true as const };
		}),
	}),
	history: trpc.router({
		/** Now playing idle: latest advancing play per anime (newest first) + advancing plays in the last 7 days. */
		recentPlays: trpc.procedure.query(async ({ ctx }) => {
			const playedAt = sql<string>`max(${history.lastModified})`;
			// sqlite returns the bare episode column from the max() row
			const rows = await ctx.db
				.select({ animeId: history.animeId, episode: history.episode, playedAt })
				.from(history)
				.where(and(eq(history.kind, "history"), eq(history.advanced, 1), gt(history.animeId, 0), ownHistory()))
				.groupBy(history.animeId)
				.orderBy(desc(playedAt));
			const weekAgo = formatHistoryStamp(Date.now() - 7 * 24 * 60 * 60 * 1000);
			const [week] = await ctx.db
				.select({ value: count() })
				.from(history)
				.where(and(eq(history.kind, "history"), eq(history.advanced, 1), gt(history.episode, 0), gte(history.lastModified, weekAgo), ownHistory()));
			return {
				plays: rows.map((row) => {
					const time = parseHistoryStamp(row.playedAt);
					return { ...row, playedAt: Number.isNaN(time) ? row.playedAt : new Date(time).toISOString() };
				}),
				watchedLastWeek: week?.value ?? 0,
			};
		}),
		/** History page: queued rows (first page only) + history newest first, `limit` per page, cursor = "lastModified|id" of the last row. */
		page: trpc.procedure
			.input(z.object({ cursor: z.string().nullish(), limit: z.number().int().min(1).max(500).default(200), types: z.array(z.enum(HISTORY_CHANGE_TYPES)).optional() }))
			.query(async ({ ctx, input }) => {
				const language = loadAppSettings().titleLanguage;
				const fields = {
					id: history.id,
					animeId: history.animeId,
					title: history.title,
					episode: history.episode,
					lastModified: history.lastModified,
					kind: history.kind,
					changes: history.changes,
					animeTitle: anime.title,
					titles: anime.titles,
					coverUrl: anime.coverUrl,
				};
				const typeFilter = historyTypeFilter(input.types ?? []);
				const [stamp, id] = input.cursor ? [input.cursor.slice(0, input.cursor.lastIndexOf("|")), input.cursor.slice(input.cursor.lastIndexOf("|") + 1)] : [null, null];
				const rows = await ctx.db
					.select(fields)
					.from(history)
					.leftJoin(anime, eq(anime.id, history.animeId))
					.where(
						and(
							eq(history.kind, "history"),
							ownHistory(),
							typeFilter,
							stamp != null && id != null ? or(lt(history.lastModified, stamp), and(eq(history.lastModified, stamp), lt(history.id, id))) : undefined,
						),
					)
					.orderBy(desc(history.lastModified), desc(history.id))
					.limit(input.limit + 1);
				const shape = (row: (typeof rows)[number]) => ({
					id: row.id,
					animeId: row.animeId,
					title: row.animeTitle ? displayTitleFromRow(row.animeTitle, row.titles, language) : row.title,
					episode: row.episode,
					lastModified: row.lastModified,
					changes: parseHistoryChanges(row.changes),
					coverUrl: row.coverUrl ?? "",
				});
				const items = rows.slice(0, input.limit).map(shape);
				const last = items.at(-1);
				const queued = input.cursor
					? []
					: (
							await ctx.db
								.select(fields)
								.from(history)
								.leftJoin(anime, eq(anime.id, history.animeId))
								.where(and(eq(history.kind, "queued"), ownHistory(), typeFilter))
								.orderBy(desc(history.lastModified))
						).map(shape);
				return { queued, items, nextCursor: rows.length > input.limit && last ? `${last.lastModified}|${last.id}` : null };
			}),
		queuedCount: trpc.procedure.query(async ({ ctx }) => {
			return countQueued(ctx.db);
		}),
		onFlush: trpc.procedure.subscription(() => {
			return observable<null>((emit) => {
				return subscribeHistoryFlush(() => {
					emit.next(null);
				});
			});
		}),
		latest: trpc.procedure.query(async ({ ctx }) => {
			const rows = await ctx.db
				.select({
					title: history.title,
					episode: history.episode,
					animeId: history.animeId,
					coverUrl: anime.coverUrl,
					bannerUrl: anime.bannerUrl,
				})
				.from(history)
				.leftJoin(anime, eq(anime.id, history.animeId))
				.where(and(eq(history.kind, "history"), eq(history.advanced, 1), ownHistory()))
				.orderBy(desc(history.lastModified))
				.limit(1);
			const row = rows[0];
			if (!row) {
				return null;
			}
			return {
				title: row.title,
				episode: row.episode,
				animeId: row.animeId > 0 ? row.animeId : null,
				coverUrl: row.coverUrl || null,
				bannerUrl: row.bannerUrl || null,
			};
		}),
		// several ids: the history page merges episode runs into one row
		remove: trpc.procedure.input(z.object({ ids: z.array(z.string().min(1)).min(1).max(500) })).mutation(({ ctx, input }) => {
			// one transaction, own rows only: a queue entry and its history row go together
			ctx.db.transaction((tx) => {
				const mine = and(inArray(history.id, input.ids), ownHistory());
				const queued = tx
					.select({ animeId: history.animeId })
					.from(history)
					.where(and(mine, eq(history.kind, "queued")))
					.all();
				if (queued.length > 0) {
					tx.delete(syncQueue)
						.where(
							inArray(
								syncQueue.animeId,
								queued.map((row) => row.animeId),
							),
						)
						.run();
				}
				tx.delete(history).where(mine).run();
			});
			return { ok: true as const };
		}),
		importStatus: trpc.procedure.query(({ ctx }) => getHistoryImportStatus(ctx.db)),
		importFull: trpc.procedure.mutation(({ ctx }) => {
			importFullHistory(ctx.db);
			return { ok: true as const };
		}),
		// continues from the saved cursor; a no-op while one runs
		importRetry: trpc.procedure.mutation(({ ctx }) => {
			startHistoryImport(ctx.db);
			return { ok: true as const };
		}),
		clear: trpc.procedure.input(z.object({ kind: z.enum(["history", "queued"]) })).mutation(({ ctx, input }) => {
			if (input.kind === "history") {
				// imported rows go with the rest; the next sync imports them again instead of skipping them for good
				clearImportCursor(ctx.db, historyAccount());
			}
			ctx.db.transaction((tx) => {
				if (input.kind === "queued") {
					tx.delete(syncQueue).run();
				}
				tx.delete(history)
					.where(and(eq(history.kind, input.kind), ownHistory()))
					.run();
			});
			return { ok: true as const };
		}),
	}),
	statistics: trpc.router({
		summary: trpc.procedure.input(z.object({ scope: z.enum(["all", "anilist", "myanimelist", "kitsu"]).optional() }).optional()).query(async ({ ctx, input }) => {
			const active = activeService();
			const scope = input?.scope ?? active;
			// active first: merges keep its rows, whose ids the info page can open
			const services: AccountService[] = scope === "all" ? [active, ...(["anilist", "myanimelist", "kitsu"] as const).filter((service) => service !== active)] : [scope];
			const sources = services.flatMap((service) => {
				const db = service === active ? ctx.db : openServiceDatabaseReadonly(service);
				// other service DBs may predate the account column, so only the open one is filtered
				return db ? [{ db, path: serviceDatabasePath(service), account: service === active ? historyAccount() : undefined, active: service === active }] : [];
			});
			return loadStatistics(sources);
		}),
	}),
	settings: trpc.router({
		get: trpc.procedure.query(() => {
			return loadSettingsFormValues();
		}),
		onChange: trpc.procedure.subscription(() => {
			return observable<ReturnType<typeof loadSettingsFormValues>>((emit) => {
				const push = (): void => {
					emit.next(loadSettingsFormValues());
				};
				const stopSettings = subscribeSettings(push);
				const stopFilters = subscribeFilters(push);
				return () => {
					stopSettings();
					stopFilters();
				};
			});
		}),
		set: trpc.procedure.input(settingsFormPatchSchema).mutation(async ({ ctx, input }) => {
			const prev = loadAppSettings();
			const next = patchSettingsForm(input);
			if (next.titleLanguage !== prev.titleLanguage) {
				const rows = await ctx.db.select({ titles: anime.titles }).from(anime);
				if (rows.some((row) => !parseStoredTitles(row.titles))) {
					requestAniListSync();
				}
			}
			return next;
		}),
		addLibraryFolder: trpc.procedure.input(z.object({ path: z.string().min(1) })).mutation(({ input }) => {
			const path = normalizeFolderPath(input.path);
			const current = loadAppSettings();
			if (folderPathExists(current.libraryFolders, path)) {
				return loadSettingsFormValues();
			}
			patchAppSettings({
				libraryFolders: [...current.libraryFolders, { path }],
			});
			return loadSettingsFormValues();
		}),
		cacheSummary: trpc.procedure.query(async ({ ctx }) => loadCacheSummary(ctx.db)),
		clearCache: trpc.procedure.input(z.object({ kinds: cacheKindsSchema })).mutation(async ({ ctx, input }) => {
			const summary = await clearCacheKinds(ctx.db, input.kinds);
			if (input.kinds.includes("torrentHistory")) {
				forgetArchivedTorrents();
			}
			return summary;
		}),
	}),
	media: trpc.router({
		nowPlaying: trpc.procedure.query(() => getNowPlayingSnapshot()),
		onNowPlaying: trpc.procedure.subscription(() => nowPlayingObservable()),
		confirmUpdate: trpc.procedure.mutation(async () => {
			await confirmPendingUpdate();
			return { ok: true as const };
		}),
		skipUpdate: trpc.procedure.mutation(async () => {
			await skipPendingUpdate();
			return { ok: true as const };
		}),
		skipSection: trpc.procedure.mutation(() => {
			skipCurrentSection();
			return { ok: true as const };
		}),
		skipStatus: trpc.procedure.query(() => skipStatus()),
		/** Status of each player connection; addresses come from the form so an unsaved path can be tried. */
		discordStatus: trpc.procedure.query(async () => discordConnectionState(await loadAppSettings())),
		connectionPlayers: trpc.procedure.query(() => PLAYER_CONNECTIONS.map((connection) => ({ id: connection.id, processes: [...connection.processes] }))),
		playerConnections: trpc.procedure.input(z.object({ addresses: z.record(z.string(), z.string().max(300)) })).query(async ({ input }) =>
			Promise.all(
				PLAYER_CONNECTIONS.map(async (connection) => {
					const hit = await readConnection(connection, { playerConnectionAddresses: input.addresses });
					return {
						id: connection.id,
						processes: [...connection.processes],
						autoAddresses: connection.autoAddresses(),
						setupLine: connection.setupLine(),
						address: hit?.address ?? null,
						filePath: hit?.progress.filePath ?? null,
						percent: hit ? playedPercent(hit.progress) : null,
						position: hit?.progress.position ?? null,
						duration: hit?.progress.duration ?? null,
					};
				}),
			),
		),
		chooseMatch: trpc.procedure.input(z.object({ animeId: z.number().int() })).mutation(async ({ input }) => {
			await chooseNowPlayingMatch(input.animeId);
			return getNowPlayingSnapshot();
		}),
	}),
	library: trpc.router({
		onIndex: trpc.procedure.subscription(() => {
			return observable<null>((emit) => {
				return subscribeLibraryIndex(() => {
					emit.next(null);
				});
			});
		}),
		summary: trpc.procedure.query(async ({ ctx }) => loadLibrarySummary(ctx.db)),
		scan: trpc.procedure.mutation(async ({ ctx }) => {
			return scanAvailableEpisodes(ctx.db);
		}),
		scanAll: trpc.procedure.mutation(async ({ ctx }) => {
			return scanLibrary(ctx.db);
		}),
		scanFolder: trpc.procedure.input(z.object({ path: z.string().min(1) })).mutation(async ({ ctx, input }) => {
			// same roots as desktop.openPath: library folders and the folders set on titles
			const folders = await ctx.db.select({ folder: anime.folder }).from(anime);
			const roots = [...loadAppSettings().libraryFolders.map((entry) => entry.path), ...folders.map((row) => row.folder)];
			if (!isPathInsideAny(input.path, roots)) {
				throw new TRPCError({ code: "BAD_REQUEST", message: "Path is outside the library" });
			}
			return scanLibraryPaths(ctx.db, [input.path]);
		}),
		folders: trpc.procedure.input(z.object({ root: z.string().min(1) })).query(async ({ ctx, input }) => {
			return listRootFolders(ctx.db, input.root);
		}),
		assignFolder: trpc.procedure.input(z.object({ path: z.string().min(1), animeId: z.number().int() })).mutation(async ({ ctx, input }) => {
			// off-list picks come from search and may not be cached yet; offline, assignFolder still accepts a cached row
			await activeProvider()
				.ensureAnime(ctx.db, input.animeId)
				.catch(() => undefined);
			return assignFolder(ctx.db, input);
		}),
		setKind: trpc.procedure.input(z.object({ root: z.string().min(1), kind: z.enum(LIBRARY_KINDS) })).mutation(async ({ ctx, input }) => {
			await setLibraryKind(ctx.db, input);
			return { ok: true as const };
		}),
		folderFiles: trpc.procedure.input(z.object({ path: z.string().min(1) })).query(async ({ ctx, input }) => listFolderFiles(ctx.db, input)),
		assignFile: trpc.procedure.input(z.object({ path: z.string().min(1), animeId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
			await activeProvider()
				.ensureAnime(ctx.db, input.animeId)
				.catch(() => undefined);
			const result = await assignFile(ctx.db, input);
			// the file may be playing right now
			await rematchPlaying(input.path);
			return result;
		}),
		clearFileMatch: trpc.procedure.input(z.object({ path: z.string().min(1) })).mutation(async ({ ctx, input }) => {
			const result = await clearFileMatch(ctx.db, input);
			await rematchPlaying(input.path);
			return result;
		}),
		setFileIgnored: trpc.procedure.input(z.object({ path: z.string().min(1), ignored: z.boolean() })).mutation(async ({ ctx, input }) => {
			await setFileIgnored(ctx.db, input);
			return { ok: true as const };
		}),
		addFolderRule: trpc.procedure.input(folderRuleInputSchema).mutation(async ({ ctx, input }) => {
			await activeProvider()
				.ensureAnime(ctx.db, input.animeId)
				.catch(() => undefined);
			return addFolderRule(ctx.db, input);
		}),
		updateFolderRule: trpc.procedure.input(folderRuleUpdateSchema).mutation(async ({ ctx, input }) => {
			await activeProvider()
				.ensureAnime(ctx.db, input.animeId)
				.catch(() => undefined);
			await updateFolderRule(ctx.db, input);
			return { ok: true as const };
		}),
		removeFolderRule: trpc.procedure.input(z.object({ id: z.string().min(1) })).mutation(async ({ ctx, input }) => {
			await removeFolderRule(ctx.db, input);
			return { ok: true as const };
		}),
		clearFolder: trpc.procedure.input(z.object({ path: z.string().min(1), ignore: z.boolean() })).mutation(async ({ ctx, input }) => {
			await clearFolder(ctx.db, input);
			return { ok: true as const };
		}),
		removeFolderOwner: trpc.procedure.input(z.object({ path: z.string().min(1), animeId: z.number().int() })).mutation(({ ctx, input }) => {
			removeFolderOwner(ctx.db, input);
			return { ok: true as const };
		}),
		unignoreFolder: trpc.procedure.input(z.object({ path: z.string().min(1) })).mutation(async ({ ctx, input }) => {
			await unignoreFolder(ctx.db, input);
			return { ok: true as const };
		}),
		episodes: trpc.procedure.input(z.object({ animeId: z.number().int() })).query(async ({ ctx, input }) => {
			return listEpisodes(ctx.db, input.animeId);
		}),
		episodeFiles: trpc.procedure.input(z.object({ animeId: z.number().int() })).query(async ({ ctx, input }) => {
			return listEpisodeFiles(ctx.db, input.animeId);
		}),
		playEpisode: trpc.procedure.input(z.object({ animeId: z.number().int(), episode: z.number().int() })).mutation(async ({ ctx, input }) => {
			return playEpisode(ctx.db, input.animeId, input.episode);
		}),
		playNext: trpc.procedure
			.input(
				z.object({
					animeId: z.number().int(),
					afterEpisode: z.number().int().optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				return playNext(ctx.db, input.animeId, input.afterEpisode);
			}),
		playRandom: trpc.procedure.input(z.object({ animeId: z.number().int() })).mutation(async ({ ctx, input }) => {
			return playRandom(ctx.db, input.animeId);
		}),
	}),
	torrents: trpc.router({
		list: trpc.procedure.query(async ({ ctx }) => {
			return applyTorrentView(ctx.db);
		}),
		onList: trpc.procedure.subscription(() => {
			return observable<ReturnType<typeof getTorrentItems>>((emit) => {
				emit.next(getTorrentItems());
				return subscribeTorrentItems((next) => {
					emit.next(next);
				});
			});
		}),
		poll: trpc.procedure.query(() => getTorrentPollStatus()),
		onPoll: trpc.procedure.subscription(() => {
			return observable<ReturnType<typeof getTorrentPollStatus>>((emit) => {
				emit.next(getTorrentPollStatus());
				return subscribeTorrentPollStatus((next) => {
					emit.next(next);
				});
			});
		}),
		refresh: trpc.procedure.mutation(async ({ ctx }) => {
			return checkTorrents(ctx.db, true);
		}),
		search: trpc.procedure.input(z.object({ title: z.string().min(1) })).mutation(async ({ ctx, input }) => {
			return searchTorrents(input.title, ctx.db);
		}),
		download: trpc.procedure.input(z.object({ guid: z.string().min(1) })).mutation(async ({ ctx, input }) => {
			await downloadTorrent(input.guid, ctx.db);
			return { ok: true as const };
		}),
		downloadMarked: trpc.procedure.input(z.object({ guids: z.array(z.string().min(1)) })).mutation(async ({ ctx, input }) => {
			await downloadSelectedTorrents(input.guids, ctx.db);
			return { ok: true as const };
		}),
		discard: trpc.procedure.input(z.object({ guid: z.string().min(1) })).mutation(({ input }) => {
			return discardTorrent(input.guid);
		}),
		discardMany: trpc.procedure.input(z.object({ guids: z.array(z.string().min(1)).min(1) })).mutation(({ input }) => discardTorrents(input.guids)),
		discardAnime: trpc.procedure
			.input(
				z.object({
					animeId: z.number().int(),
					title: z.string(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				return discardAnimeFilter(input.animeId, input.title, ctx.db);
			}),
		preferFansub: trpc.procedure
			.input(
				z.object({
					animeId: z.number().int(),
					group: z.string().min(1),
					title: z.string(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				return preferFansubFilter(input.animeId, input.group, input.title, ctx.db);
			}),
	}),
	notice: trpc.router({
		current: trpc.procedure.query(() => getAppNotice()),
		onNotice: trpc.procedure.subscription(() => {
			return observable<ReturnType<typeof getAppNotice>>((emit) => {
				emit.next(getAppNotice());
				return subscribeAppNotice((next) => {
					emit.next(next);
				});
			});
		}),
	}),
	activity: trpc.router({
		snapshot: trpc.procedure.query(() => getActivitySnapshot()),
		dismiss: trpc.procedure.input(z.object({ id: z.string().optional() })).mutation(({ input }) => {
			dismissActivity(input.id);
		}),
		/** A renderer action failed with nobody handling the error; record it so the user sees it. */
		reportError: trpc.procedure.input(z.object({ message: z.string().max(500) })).mutation(({ input }) => {
			completeActivity({ source: "ui", title: t("main.ui.actionFailed"), body: input.message, status: "error" });
		}),
		onChange: trpc.procedure.subscription(() => {
			return observable<ReturnType<typeof getActivitySnapshot>>((emit) => {
				emit.next(getActivitySnapshot());
				return subscribeActivity((next) => {
					emit.next(next);
				});
			});
		}),
	}),
	startup: trpc.router({
		snapshot: trpc.procedure.query(() => startupSnapshot()),
		onChange: trpc.procedure.subscription(() => {
			return observable<ReturnType<typeof startupSnapshot>>((emit) => {
				emit.next(startupSnapshot());
				return subscribeStartup((next) => {
					emit.next(next);
				});
			});
		}),
	}),
	account: accountRouter,
	anilist: catalogRouter,
	community: communityRouter,
	covers: coversRouter,
	updater: updaterRouter,
	desktop: desktopRouter,
	entity: entityRouter,
	recap: recapRouter,
});

export type AppRouter = typeof appRouter;

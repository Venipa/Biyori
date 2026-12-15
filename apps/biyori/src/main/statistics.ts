import { stat } from "node:fs/promises";
import { and, eq, exists, gt, gte, ne, or, sql } from "drizzle-orm";
import { parseStoredTitles } from "../lib/anime-titles";
import { formatHistoryStamp, parseHistoryStamp } from "../lib/history-stamp";
import { parseJsonArray } from "../lib/parse-json-array";
import { compactText } from "../lib/title-search";
import { displayTitleFromRow } from "./anilist/map";
import { totalNamedFiles, totalTorrentFiles } from "./cache";
import type { DatabaseClient } from "./db";
import { anime, episodeFile, history, listEntry, mediaCache } from "./db/schema";
import { buildFanInsights, type FanInsights } from "./fan-insights";
import { appUptimeSeconds, connectionCounts } from "./http-stats";
import { appCacheDir, appFeedDir } from "./lib/app-paths";
import { loadAppSettings } from "./settings";
import { ACTIVITY_WEEKS, mergeByTitle, type StatisticsSummary, summarizeActivity, summarizeList, type TopRatedTitle, topRatedTitles, type WatchActivity } from "./statistics-core";

export type StatisticsResult = StatisticsSummary & {
	activity: WatchActivity;
	fan: FanInsights;
	topRated: TopRatedTitle[];
	localAnimeCount: number;
	imageCount: number;
	imageSizeBytes: number;
	torrentCount: number;
	torrentSizeBytes: number;
	episodeFileCount: number;
	episodeFileSizeBytes: number;
	databaseSizeBytes: number;
	connectionsSucceeded: number;
	connectionsFailed: number;
	connectionCount: number;
	uptimeSeconds: number;
};

async function sqliteFootprintBytes(dbPath: string): Promise<number> {
	let total = 0;
	for (const path of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
		try {
			const info = await stat(path);
			if (info.isFile()) {
				total += info.size;
			}
		} catch {}
	}
	return total;
}

/** account: filter history to it (unclaimed rows included); unset reads all of the DB's history */
/** active: the DB the app runs on, the only one whose anime ids the info page can open */
export type StatisticsSource = { db: DatabaseClient; path: string; account?: string; active?: boolean };

async function loadSourceRows(database: DatabaseClient, activitySince: string, account: string | undefined) {
	const [rows, localRows, images, fileRows, diskFiles, historyRows, watchRows] = await Promise.all([
		database
			.select({
				title: anime.title,
				status: listEntry.status,
				episodes: anime.episodes,
				lastAiredEpisode: anime.lastAiredEpisode,
				episodesWatched: listEntry.episodesWatched,
				timesRewatched: listEntry.timesRewatched,
				durationMinutes: anime.durationMinutes,
				type: anime.type,
				score: listEntry.score,
				airingStatus: anime.airingStatus,
				genres: anime.genres,
				id: anime.id,
				titles: anime.titles,
				coverUrl: anime.coverUrl,
				averageScore: anime.averageScore,
				popularity: anime.popularity,
				tags: anime.tags,
				startDate: anime.startDate,
				endDate: anime.endDate,
				dateCompleted: listEntry.dateCompleted,
			})
			.from(listEntry)
			.innerJoin(anime, eq(listEntry.animeId, anime.id)),
		// "local" = has episode files on disk or a linked library folder
		database
			.select({ title: anime.title, titles: anime.titles })
			.from(anime)
			.where(or(ne(anime.folder, ""), exists(database.select({ id: episodeFile.id }).from(episodeFile).where(eq(episodeFile.animeId, anime.id))))),
		database.select({ fileName: mediaCache.fileName }).from(mediaCache),
		// rows are per episode: files and bytes count each path once, the library count is distinct episodes
		database
			.select({
				animeId: episodeFile.animeId,
				files: sql<number>`count(distinct ${episodeFile.path})`.mapWith(Number),
				episodes: sql<number>`count(distinct ${episodeFile.episode})`.mapWith(Number),
			})
			.from(episodeFile)
			.groupBy(episodeFile.animeId),
		// a file is one row per episode it covers; sizes count each path once (also across services)
		database.selectDistinct({ path: episodeFile.path, size: episodeFile.size }).from(episodeFile),
		database
			.select({
				lastModified: history.lastModified,
				episode: history.episode,
				durationMinutes: anime.durationMinutes,
				animeId: history.animeId,
				title: anime.title,
				titles: anime.titles,
				coverUrl: anime.coverUrl,
			})
			.from(history)
			.leftJoin(anime, eq(history.animeId, anime.id))
			.where(
				and(
					eq(history.kind, "history"),
					// score, note and date edits are history rows too
					eq(history.advanced, 1),
					gt(history.episode, 0),
					gte(history.lastModified, activitySince),
					account === undefined ? undefined : or(eq(history.account, account), eq(history.account, "")),
				),
			),
		// every watch, not only the calendar's weeks: the fan insights' rhythm reads all of it
		database
			.select({ lastModified: history.lastModified, episode: history.episode })
			.from(history)
			.where(
				and(
					eq(history.kind, "history"),
					eq(history.advanced, 1),
					gt(history.episode, 0),
					account === undefined ? undefined : or(eq(history.account, account), eq(history.account, "")),
				),
			),
	]);
	return { rows, localRows, images, fileRows, diskFiles, historyRows, watchRows };
}

/** Stats over one or more service DBs ("all accounts" sums them). */
export async function loadStatistics(sources: StatisticsSource[]): Promise<StatisticsResult> {
	// same "YYYY-MM-DD HH:mm" UTC format as history stamps, so the string compare works
	const activitySince = formatHistoryStamp(Date.now() - ACTIVITY_WEEKS * 7 * 24 * 60 * 60 * 1000);
	const perSource = await Promise.all(sources.map((source) => loadSourceRows(source.db, activitySince, source.account)));
	const merge = sources.length > 1;
	const titleKeys = (row: { title: string; titles: string }) => {
		const titles = parseStoredTitles(row.titles);
		return [row.title, titles?.romaji, titles?.english, titles?.native].map((title) => (title ? compactText(title) : ""));
	};
	const progress = (row: { episodesWatched: number; timesRewatched: number; episodes: number }) => row.episodesWatched + row.timesRewatched * row.episodes;
	const listed = perSource.flatMap((source, index) => {
		const libraryById = new Map<number, number>();
		for (const file of source.fileRows) {
			libraryById.set(file.animeId, file.episodes);
		}
		return source.rows.map((row) => ({ ...row, libraryEpisodeCount: libraryById.get(row.id) ?? 0, active: sources[index]?.active === true }));
	});
	// "all accounts": the same anime on two services counts once, keeping the entry with the most progress
	const mergedRows = merge
		? mergeByTitle(
				listed,
				titleKeys,
				(candidate, current) => progress(candidate) > progress(current) || (progress(candidate) === progress(current) && current.score === null && candidate.score !== null),
			)
		: listed;
	// a merged row may come from another service: open and show it through the active service's same title
	const activeByKey = new Map(
		listed
			.filter((row) => row.active)
			.flatMap((row) =>
				titleKeys(row)
					.filter(Boolean)
					.map((key) => [key, row] as const),
			),
	);
	const rows = mergedRows.map((row) => {
		const twin = row.active
			? undefined
			: titleKeys(row)
					.map((key) => activeByKey.get(key))
					.find(Boolean);
		return twin ? { ...row, id: twin.id, coverUrl: twin.coverUrl, active: true } : row;
	});
	const { titleLanguage } = loadAppSettings();
	const allHistory = perSource.flatMap((source, index) =>
		source.historyRows.map((row) => ({
			lastModified: row.lastModified,
			episode: row.episode,
			durationMinutes: row.durationMinutes ?? 0,
			animeId: sources[index]?.active ? row.animeId : null,
			title: row.title ? displayTitleFromRow(row.title, row.titles, titleLanguage) : undefined,
			coverUrl: row.coverUrl ?? "",
		})),
	);
	// the tracker logs one watch into every connected service's DB
	const historyRows = merge ? [...new Map(allHistory.toReversed().map((row) => [`${row.lastModified}|${row.episode}`, row])).values()] : allHistory;
	const watches = perSource.flatMap((source) => source.watchRows);
	const fan = buildFanInsights(
		rows.map((row) => ({
			id: row.id,
			canOpen: row.active,
			title: displayTitleFromRow(row.title, row.titles, titleLanguage),
			status: row.status,
			score: row.score,
			averageScore: row.averageScore,
			popularity: row.popularity,
			genres: parseJsonArray(row.genres),
			tags: parseJsonArray(row.tags),
			startDate: row.startDate,
			endDate: row.endDate,
			dateCompleted: row.dateCompleted,
			timesRewatched: row.timesRewatched,
			episodes: row.episodes,
			durationMinutes: row.durationMinutes,
		})),
		// the tracker logs one watch into every connected service's DB
		(merge ? [...new Map(watches.map((row) => [`${row.lastModified}|${row.episode}`, row])).values()] : watches).map((row) => parseHistoryStamp(row.lastModified)),
	);
	const localRows = perSource.flatMap((source) => source.localRows);
	const localAnimeCount = merge ? mergeByTitle(localRows, titleKeys, () => false).length : localRows.length;
	// cache files are shared between services; count each once
	const imageNames = [...new Set(perSource.flatMap((source) => source.images.map((row) => row.fileName)))];
	const diskFiles = new Map(perSource.flatMap((source) => source.diskFiles.map((file) => [file.path, file.size] as const)));
	const episodeFileCount = diskFiles.size;
	let episodeFileSizeBytes = 0;
	for (const size of diskFiles.values()) {
		episodeFileSizeBytes += size;
	}
	const entries = rows.map((row) => ({
		title: row.title,
		status: row.status,
		episodes: row.episodes,
		lastAiredEpisode: row.lastAiredEpisode,
		episodesWatched: row.episodesWatched,
		timesRewatched: row.timesRewatched,
		durationMinutes: row.durationMinutes,
		type: row.type,
		score: row.score,
		airingStatus: row.airingStatus,
		genres: parseJsonArray(row.genres),
		libraryEpisodeCount: row.libraryEpisodeCount,
		id: row.id,
		coverUrl: row.coverUrl ?? undefined,
	}));
	const [imageFiles, torrentFiles, databaseSizeBytes] = await Promise.all([
		totalNamedFiles(appCacheDir(), imageNames),
		totalTorrentFiles(appFeedDir()),
		Promise.all(sources.map((source) => sqliteFootprintBytes(source.path))).then((sizes) => sizes.reduce((sum, size) => sum + size, 0)),
	]);
	const connections = connectionCounts();

	return {
		...summarizeList(entries),
		activity: summarizeActivity(historyRows),
		fan,
		topRated: topRatedTitles(rows.map((row) => ({ id: row.id, title: displayTitleFromRow(row.title, row.titles, titleLanguage), score: row.score, coverUrl: row.coverUrl }))),
		localAnimeCount,
		imageCount: imageFiles.count,
		imageSizeBytes: imageFiles.sizeBytes,
		torrentCount: torrentFiles.count,
		torrentSizeBytes: torrentFiles.sizeBytes,
		episodeFileCount,
		episodeFileSizeBytes,
		databaseSizeBytes,
		connectionsSucceeded: connections.succeeded,
		connectionsFailed: connections.failed,
		connectionCount: connections.succeeded + connections.failed,
		uptimeSeconds: appUptimeSeconds(),
	};
}

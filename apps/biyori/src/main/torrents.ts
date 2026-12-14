import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { logger } from "@biyori/logger";
import { t } from "@biyori/translations/i18n";
import { asc, count, eq, inArray } from "drizzle-orm";
import { shell } from "electron";
import type { AppSettings } from "../lib/schemas/app-settings";
import { fillTorrentSearchUrl, torrentSearchUrlForFeed } from "../lib/torrent-feeds";
import { completeActivity, pushNotice } from "./activity";
import type { DatabaseClient } from "./db";
import { appSetting, episodeFile, torrentArchive } from "./db/schema";
import { appFeedDir } from "./lib/app-paths";
import { safeFileStem } from "./lib/file";
import { isTorrentLink } from "./lib/open-guard";
import { setAppNotice } from "./notice";
import { activeProvider } from "./providers";
import { loadAppSettings, loadTorrentFiltersFile, patchTorrentFiltersFile, subscribeFilters, subscribeSettings } from "./settings";
import { backoffMs, firstFetchDelay, isRateLimited } from "./torrents/feed-pace";
import {
	addDiscardAnimeFilter,
	applyArchiveFilter,
	applyTorrentFilters,
	compareTorrentState,
	setFansubFilter,
	type TorrentFilterItem,
	type TorrentFilterSubject,
} from "./torrents/filter";
import { fetchPastCloudflare } from "./torrents/flaresolverr";
import { parseRssItems } from "./torrents/rss";
import { isTorrentPayload } from "./torrents/torrent-payload";
import { type ParsedTorrentRow, torrentRowsFromHits } from "./torrents/torrent-rows";
import { hana } from "./track/hana-client";
import { ensureHanaStore, loadCandidates, matchById } from "./track/match";
import { refreshRelations } from "./track/relations";
import type { MatchedAnime } from "./track/types";

export type TorrentItem = {
	guid: string;
	title: string;
	link: string;
	infoLink: string;
	matched: boolean;
	seenAt: string;
	animeId: number | null;
	animeTitle: string;
	coverUrl: string;
	airingStatus: string;
	episode: number | null;
	group: string;
	size: string;
	videoFormat: string;
	seeders: number | null;
	leechers: number | null;
	downloads: number | null;
	description: string;
	filename: string;
	pubDate: string;
	parse: ParsedTorrentRow["parse"];
	state: TorrentFilterItem["state"];
	newEpisode: boolean;
};

export { parseRssItems };

const TORRENT_CHECK_DELAY_MS = 4000;

export type TorrentPollStatus = {
	enabled: boolean;
	nextCheckAt: number | null;
};

let db: DatabaseClient | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let firstCheckTimer: ReturnType<typeof setTimeout> | null = null;
let items: TorrentItem[] = [];
const discardedGuids = new Set<string>();
const torrentListeners = new Set<(next: TorrentItem[]) => void>();
const pollListeners = new Set<(next: TorrentPollStatus) => void>();
let pollStatus: TorrentPollStatus = { enabled: false, nextCheckAt: null };

type FeedCache = {
	rows: ParsedTorrentRow[];
	available: Set<string>;
	seenByGuid: Map<string, string>;
	archivedTitles: Set<string>;
};

let feedCache: FeedCache | null = null;

function emitTorrentItems(): TorrentItem[] {
	const next = getTorrentItems();
	for (const listener of torrentListeners) {
		listener(next);
	}
	return next;
}

export function subscribeTorrentItems(listener: (next: TorrentItem[]) => void): () => void {
	torrentListeners.add(listener);
	return () => {
		torrentListeners.delete(listener);
	};
}

export function getTorrentPollStatus(): TorrentPollStatus {
	return pollStatus;
}

export function subscribeTorrentPollStatus(listener: (next: TorrentPollStatus) => void): () => void {
	pollListeners.add(listener);
	return () => {
		pollListeners.delete(listener);
	};
}

function setTorrentPollStatus(next: TorrentPollStatus): void {
	pollStatus = next;
	for (const listener of pollListeners) {
		listener(pollStatus);
	}
}

function torrentPollIntervalMs(minutes: number): number {
	return Math.max(10, minutes) * 60 * 1000;
}

function availableKey(animeId: number, episode: number): string {
	return `${animeId}:${episode}`;
}

async function loadAvailableEpisodes(database: DatabaseClient): Promise<Set<string>> {
	const rows = await database
		.select({
			animeId: episodeFile.animeId,
			episode: episodeFile.episode,
		})
		.from(episodeFile);
	return new Set(rows.map((row) => availableKey(row.animeId, row.episode)));
}

function toSubject(row: ParsedTorrentRow, available: Set<string>): TorrentFilterSubject {
	const match = row.match;
	const episodeHigh = row.episodeHigh ?? row.episode ?? 0;
	const episodeLow = row.episodeLow ?? episodeHigh;
	return {
		title: row.entry.title,
		category: row.category || row.entry.category || "Anime",
		description: row.entry.description,
		link: row.entry.link,
		fileSizeBytes: row.entry.fileSizeBytes,
		animeId: match?.id ?? null,
		animeTitle: match?.title || row.parsedTitle || row.entry.title,
		dateStart: "",
		dateEnd: "",
		episodes: match?.episodes ?? 0,
		airingStatus: match?.airingStatus ?? "",
		type: match?.type ?? "",
		notes: match?.notes ?? "",
		userStatus: match?.status ?? "Not in list",
		episodeHigh,
		episodeLow,
		releaseVersion: row.releaseVersion,
		episodeAvailable: match != null && episodeHigh > 0 && available.has(availableKey(match.id, episodeHigh)),
		group: row.group,
		videoResolution: row.videoResolution,
		videoTerms: row.videoTerms,
		watched: match?.episodesWatched ?? 0,
	};
}

function toTorrentItem(row: ParsedTorrentRow, seenAt: string, state: TorrentItem["state"], newEpisode: boolean): TorrentItem {
	const match = row.match;
	return {
		guid: row.entry.guid,
		title: row.entry.title,
		link: row.entry.link,
		infoLink: row.entry.infoLink,
		matched: Boolean(match),
		seenAt,
		animeId: match?.id ?? null,
		animeTitle: match?.title || row.parsedTitle || row.entry.title,
		coverUrl: match?.coverUrl ?? "",
		airingStatus: match?.airingStatus ?? "",
		episode: row.episode,
		group: row.group,
		size: row.entry.size,
		videoFormat: row.videoFormat,
		seeders: row.entry.seeders,
		leechers: row.entry.leechers,
		downloads: row.entry.downloads,
		description: row.entry.description,
		filename: row.filename,
		pubDate: row.entry.pubDate,
		parse: row.parse ?? [],
		state,
		newEpisode,
	};
}

export function getTorrentItems(): TorrentItem[] {
	return items.filter((item) => !discardedGuids.has(item.guid) && item.state !== "discarded_hidden");
}

function materializeItems(): TorrentItem[] {
	const cache = feedCache;
	if (!cache) {
		items = [];
		return emitTorrentItems();
	}
	const file = loadTorrentFiltersFile();
	const filterItems: TorrentFilterItem[] = cache.rows.map((row) => ({
		id: row.entry.guid,
		state: "blank",
		subject: toSubject(row, cache.available),
	}));
	applyTorrentFilters(filterItems, file.filters, file.enabled);
	applyArchiveFilter(filterItems, cache.archivedTitles);
	const byGuid = new Map(filterItems.map((item) => [item.id, item]));
	const next: TorrentItem[] = [];
	for (const row of cache.rows) {
		const filtered = byGuid.get(row.entry.guid);
		const state = filtered?.state ?? "blank";
		const watched = row.match?.episodesWatched ?? 0;
		const episodeHigh = row.episodeHigh ?? row.episode ?? 0;
		const newEpisode = Boolean(row.match) && episodeHigh > watched;
		const seenAt = cache.seenByGuid.get(row.entry.guid) ?? new Date().toISOString();
		next.push(toTorrentItem(row, seenAt, state, newEpisode));
	}
	next.sort((left, right) => compareTorrentState(left.state, right.state));
	items = next;
	return emitTorrentItems();
}

export function forgetArchivedTorrents(): void {
	if (feedCache) {
		feedCache.archivedTitles = new Set();
		feedCache.seenByGuid = new Map();
	}
	materializeItems();
}

export async function applyTorrentView(database: DatabaseClient = requiredDb()): Promise<TorrentItem[]> {
	if (feedCache) {
		feedCache.available = await loadAvailableEpisodes(database);
	}
	return materializeItems();
}

export function sortDownloadQueue(rows: TorrentItem[], settings: AppSettings): TorrentItem[] {
	const dir = settings.torrentDownloadSortOrder === "descending" ? -1 : 1;
	return [...rows].sort((left, right) => {
		const leftId = left.animeId ?? Number.MAX_SAFE_INTEGER;
		const rightId = right.animeId ?? Number.MAX_SAFE_INTEGER;
		if (leftId !== rightId) {
			return leftId - rightId;
		}
		if (settings.torrentDownloadSortBy === "release_date") {
			return left.pubDate.localeCompare(right.pubDate) * dir;
		}
		return ((left.episode ?? 0) - (right.episode ?? 0)) * dir;
	});
}

async function resolveDownloadDir(settings: AppSettings, title: string, match: MatchedAnime | null): Promise<string> {
	let dir = "";
	if (settings.torrentUseAnimeFolder && match?.folder.trim()) {
		dir = match.folder.trim();
	} else if (settings.torrentFallbackOnFolder || !settings.torrentUseAnimeFolder) {
		dir = settings.torrentDownloadDir.trim();
	}
	if (dir && settings.torrentCreateSubfolder) {
		dir = join(dir, safeFileStem(match?.title || title, "torrent"));
	}
	const fileDir = settings.torrentFileDownloadPath.trim() || dir;
	if (fileDir) {
		await mkdir(fileDir, { recursive: true });
	}
	return fileDir;
}

async function spawnTorrentClient(link: string, dir: string, settings: AppSettings): Promise<void> {
	if (!settings.torrentAppOpen) {
		return;
	}
	const custom = settings.torrentAppMode === "custom" && settings.torrentAppPath.trim();
	if (custom) {
		const appPath = settings.torrentAppPath.trim();
		const args = dir ? [appPath, "--save-path", dir, link] : [appPath, link];
		await new Promise<void>((resolve, reject) => {
			const child = spawn(args[0], args.slice(1), {
				stdio: "ignore",
				detached: true,
				windowsHide: true,
			});
			child.once("error", reject);
			child.once("spawn", () => {
				child.unref();
				resolve();
			});
		});
		return;
	}
	void shell.openExternal(link).catch((error: unknown) => logger.warn("openExternal failed", error));
}

// a short hash keeps long titles that differ only at the end from overwriting each other
function torrentFileStem(title: string, link: string): string {
	return `${safeFileStem(title, "torrent")}-${createHash("sha256").update(link).digest("hex").slice(0, 6)}`;
}

async function openTorrent(link: string, title: string, settings: AppSettings, match: MatchedAnime | null): Promise<void> {
	if (!isTorrentLink(link)) {
		throw new Error("Unsupported torrent link");
	}
	const dir = await resolveDownloadDir(settings, title, match);
	const useMagnet = link.startsWith("magnet:");
	if (dir && useMagnet) {
		await writeFile(join(dir, `${torrentFileStem(title, link)}.magnet`), link, "utf8");
		await spawnTorrentClient(link, dir, settings);
		return;
	}
	if (!useMagnet && link.startsWith("http")) {
		const response = await fetchPastCloudflare(link, { headers: { Accept: "application/x-bittorrent, */*" } }, settings.torrentFlareSolverrUrl);
		if (!response.ok) {
			throw new Error(`Torrent download failed (${response.status})`);
		}
		const bytes = Buffer.from(await response.arrayBuffer());
		if (!isTorrentPayload(bytes)) {
			throw new Error("Torrent download returned an invalid payload");
		}
		const folder = appFeedDir();
		await mkdir(folder, { recursive: true });
		const filePath = join(folder, `${torrentFileStem(title, link)}.torrent`);
		await writeFile(filePath, bytes);
		await spawnTorrentClient(filePath, dir, settings);
		return;
	}
	await spawnTorrentClient(link, dir, settings);
}

const FEED_FETCHED_KEY = "torrents.feedFetchedAt";
const FEED_BLOCKED_KEY = "torrents.feedBlockedUntil";

/** Kept in the DB so app restarts don't reset the pace. */
function readStamp(database: DatabaseClient, key: string): number {
	const row = database.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, key)).get();
	return Number(row?.value) || 0;
}

function writeStamp(database: DatabaseClient, key: string, at: number): void {
	const value = String(at);
	database.insert(appSetting).values({ key, value }).onConflictDoUpdate({ target: appSetting.key, set: { value } }).run();
}

async function ingestFeed(database: DatabaseClient, feedUrl: string, force: boolean): Promise<TorrentItem[]> {
	const settings = loadAppSettings();
	// even a manual refresh must not hit the host again while it asked us to back off
	const blockedUntil = readStamp(database, FEED_BLOCKED_KEY);
	if (Date.now() < blockedUntil) {
		throw new Error(`RSS feed rate limited until ${new Date(blockedUntil).toLocaleTimeString()}`);
	}
	const response = await fetchPastCloudflare(feedUrl, undefined, settings.torrentFlareSolverrUrl);
	writeStamp(database, FEED_FETCHED_KEY, Date.now());
	if (isRateLimited(response.status)) {
		const until = Date.now() + backoffMs(response.headers.get("retry-after"), Date.now());
		writeStamp(database, FEED_BLOCKED_KEY, until);
		logger.warn(`[torrents] feed rate limited (${response.status}), pausing until ${new Date(until).toISOString()}`);
		throw new Error(`RSS feed rate limited (${response.status})`);
	}
	if (!response.ok) {
		throw new Error(`RSS feed failed (${response.status})`);
	}
	const xml = await response.text();
	const candidates = await loadCandidates(database);
	const available = await loadAvailableEpisodes(database);
	await refreshRelations(database, activeProvider().relationsColumn);
	const feed = parseRssItems(xml);
	await ensureHanaStore(database);
	const hits = await hana.recognize({ titles: feed.map((entry) => entry.title) });
	const rows = torrentRowsFromHits(feed, hits, candidates);
	const existingArchive = await database
		.select({
			guid: torrentArchive.guid,
			title: torrentArchive.title,
			seenAt: torrentArchive.seenAt,
		})
		.from(torrentArchive);
	const seenByGuid = new Map(existingArchive.map((row) => [row.guid, row.seenAt]));
	const archivedTitles = new Set(existingArchive.map((row) => row.title));
	const bootstrap = existingArchive.length === 0;
	const now = new Date().toISOString();
	const freshGuids = new Set<string>();
	for (const row of rows) {
		if (!seenByGuid.has(row.entry.guid)) {
			seenByGuid.set(row.entry.guid, now);
			freshGuids.add(row.entry.guid);
		}
	}
	feedCache = {
		rows,
		available,
		seenByGuid,
		archivedTitles,
	};
	const visible = materializeItems();
	const byGuid = new Map(items.map((item) => [item.guid, item]));
	for (const row of rows) {
		if (!freshGuids.has(row.entry.guid)) {
			continue;
		}
		const state = byGuid.get(row.entry.guid)?.state ?? "blank";
		const watched = row.match?.episodesWatched ?? 0;
		const episodeHigh = row.episodeHigh ?? row.episode ?? 0;
		const newEpisode = Boolean(row.match) && episodeHigh > watched;
		const seenAt = seenByGuid.get(row.entry.guid) ?? now;
		const announce = state === "selected" && newEpisode;
		// same guid twice in one feed, or a search and a poll at once: first write wins
		const inserted = await database
			.insert(torrentArchive)
			.values({ guid: row.entry.guid, title: row.entry.title, link: row.entry.link, matched: announce ? 1 : 0, seenAt })
			.onConflictDoNothing()
			.returning({ guid: torrentArchive.guid });
		archivedTitles.add(row.entry.title);
		if (inserted.length > 0 && announce && !force && !bootstrap) {
			const title = t("main.torrent.newTorrent", { title: row.entry.title });
			setAppNotice(title);
			pushNotice({
				source: "torrent",
				title: row.match?.title ?? row.entry.title,
				body: episodeHigh > 0 ? t("main.torrent.newTorrentEpisode", { episode: episodeHigh }) : t("main.torrent.newTorrentBody"),
				target: { action: "openTorrents", animeId: row.match?.id },
			});
			if (settings.newTorrentAction === "download" && row.entry.link) {
				try {
					await openTorrent(row.entry.link, row.entry.title, settings, row.match);
				} catch (error) {
					// one bad item must not stop the rest of the feed; it stays in the list for a manual download
					logger.warn("torrent auto-download failed", { title: row.entry.title, error });
					completeActivity({
						source: "torrent",
						title: row.entry.title,
						body: error instanceof Error ? error.message : String(error),
						status: "error",
						target: { action: "openTorrents", animeId: row.match?.id },
					});
				}
			}
		}
	}
	// shortcut: the 500 floor (settings schema) assumes all feeds together list fewer items
	await trimTorrentArchive(database, settings.torrentArchiveMaxCount);
	return visible;
}

async function trimTorrentArchive(database: DatabaseClient, maxCount: number): Promise<void> {
	if (maxCount <= 0) {
		return;
	}
	const [row] = await database.select({ total: count() }).from(torrentArchive);
	const extra = (row?.total ?? 0) - maxCount;
	if (extra <= 0) {
		return;
	}
	const oldest = await database.select({ guid: torrentArchive.guid }).from(torrentArchive).orderBy(asc(torrentArchive.seenAt)).limit(extra);
	if (oldest.length === 0) {
		return;
	}
	await database.delete(torrentArchive).where(
		inArray(
			torrentArchive.guid,
			oldest.map((item) => item.guid),
		),
	);
}

export async function checkTorrents(database: DatabaseClient = requiredDb(), force = false, feedUrl?: string): Promise<TorrentItem[]> {
	const settings = loadAppSettings();
	const url = (feedUrl ?? settings.rssFeedUrl).trim();
	if (!url) {
		feedCache = null;
		items = [];
		return emitTorrentItems();
	}
	return ingestFeed(database, url, force);
}

export async function searchTorrents(title: string, database: DatabaseClient = requiredDb()): Promise<TorrentItem[]> {
	const settings = loadAppSettings();
	const template = settings.rssSearchUrl.trim() || torrentSearchUrlForFeed(settings.rssFeedUrl) || settings.rssFeedUrl.trim();
	if (!template) {
		return getTorrentItems();
	}
	return checkTorrents(database, true, fillTorrentSearchUrl(template, title));
}

export async function downloadTorrent(guid: string, database: DatabaseClient = requiredDb()): Promise<void> {
	const item = items.find((row) => row.guid === guid);
	// a menu or dialog can hold a row a refresh already dropped
	if (!item) {
		throw new Error(t("main.torrent.gone"));
	}
	if (!item.link) {
		return;
	}
	const settings = loadAppSettings();
	const candidates = await loadCandidates(database);
	const match = item.animeId ? matchById(item.animeId, candidates) : null;
	await openTorrent(item.link, item.title, settings, match);
}

export async function downloadSelectedTorrents(guids: string[], database: DatabaseClient = requiredDb()): Promise<void> {
	const settings = loadAppSettings();
	const selected = sortDownloadQueue(
		items.filter((item) => guids.includes(item.guid)),
		settings,
	);
	const failed: string[] = [];
	for (const item of selected) {
		try {
			await downloadTorrent(item.guid, database);
		} catch (error) {
			logger.warn("[torrents] download failed", { title: item.title, error });
			failed.push(item.title);
		}
	}
	if (failed.length > 0) {
		throw new Error(`${failed.length} of ${selected.length} downloads failed: ${failed.join(", ")}`);
	}
}

export function discardTorrent(guid: string): TorrentItem[] {
	return discardTorrents([guid]);
}

/** One list push for the whole batch. */
export function discardTorrents(guids: string[]): TorrentItem[] {
	for (const guid of guids) {
		discardedGuids.add(guid);
	}
	return emitTorrentItems();
}

export async function discardAnimeFilter(animeId: number, title: string, database: DatabaseClient = requiredDb()): Promise<TorrentItem[]> {
	const file = loadTorrentFiltersFile();
	patchTorrentFiltersFile({
		filters: addDiscardAnimeFilter(file.filters, animeId, title),
	});
	return applyTorrentView(database);
}

export async function preferFansubFilter(animeId: number, group: string, title: string, database: DatabaseClient = requiredDb()): Promise<TorrentItem[]> {
	const file = loadTorrentFiltersFile();
	patchTorrentFiltersFile({
		filters: setFansubFilter(file.filters, animeId, group, title),
	});
	return applyTorrentView(database);
}

export function initTorrents(database: DatabaseClient): void {
	db = database;
	let lastRssFeedUrl = loadAppSettings().rssFeedUrl;
	void restartTorrentPoll();
	const refreshView = (): void => {
		void applyTorrentView(database).catch(() => {
			/* ignore */
		});
	};
	subscribeSettings(() => {
		const settings = loadAppSettings();
		refreshView();
		void restartTorrentPoll();
		if (settings.rssFeedUrl !== lastRssFeedUrl) {
			lastRssFeedUrl = settings.rssFeedUrl;
			void checkTorrents(database, true).catch(() => {
				/* ignore */
			});
		}
	});
	subscribeFilters(refreshView);
}

export async function restartTorrentPoll(): Promise<void> {
	if (pollTimer) {
		clearInterval(pollTimer);
		pollTimer = null;
	}
	if (firstCheckTimer) {
		clearTimeout(firstCheckTimer);
		firstCheckTimer = null;
	}
	if (!db) {
		setTorrentPollStatus({ enabled: false, nextCheckAt: null });
		return;
	}
	const settings = loadAppSettings();
	if (!settings.checkTorrentsAutomatically || !settings.rssFeedUrl) {
		setTorrentPollStatus({ enabled: false, nextCheckAt: null });
		return;
	}
	const intervalMs = torrentPollIntervalMs(settings.torrentCheckIntervalMinutes);
	const startPoll = (): void => {
		if (!db) {
			return;
		}
		void checkTorrents(db).catch((error: unknown) => {
			logger.warn("[torrents] poll failed", error);
		});
		setTorrentPollStatus({ enabled: true, nextCheckAt: Date.now() + intervalMs });
		pollTimer = setInterval(() => {
			if (!db) {
				return;
			}
			void checkTorrents(db).catch((error: unknown) => {
				logger.warn("[torrents] poll failed", error);
			});
			setTorrentPollStatus({ enabled: true, nextCheckAt: Date.now() + intervalMs });
		}, intervalMs);
	};
	// restarts and settings saves must not refetch before the interval is up
	const now = Date.now();
	const delay = firstFetchDelay(now, readStamp(db, FEED_FETCHED_KEY), readStamp(db, FEED_BLOCKED_KEY), intervalMs, TORRENT_CHECK_DELAY_MS);
	setTorrentPollStatus({ enabled: true, nextCheckAt: now + delay });
	firstCheckTimer = setTimeout(() => {
		firstCheckTimer = null;
		startPoll();
	}, delay);
}

function requiredDb(): DatabaseClient {
	if (!db) {
		throw new Error("Torrents database is not initialized");
	}
	return db;
}

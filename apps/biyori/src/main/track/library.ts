import { randomUUID } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { logger as log } from "@biyori/logger";
import { pathUnderRoot, VIDEO_EXT } from "@biyori/recognition";
import { t } from "@biyori/translations/i18n";
import { TRPCError } from "@trpc/server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { shell } from "electron";
import { betterSeriesFolder, mayImproveSeriesFolder, sortEpisodeFiles } from "../../lib/episode-files";
import { type FileMatch, fileMatchEpisode, inFileMatches, withFileMatches } from "../../lib/file-matches";
import { folderDisplayName, insideAnyFolder, isPathInsideFolder, normalizeFolderPath } from "../../lib/folder-path";
import type { RuleFields } from "../../lib/folder-rules";
import { isIgnoredFile } from "../../lib/ignore-patterns";
import { isInMoviesFolder, type LibraryKind, libraryKindOf } from "../../lib/library-kind";
import {
	classifyLibraryFiles,
	classifyRootFolders,
	dropIgnoredHits,
	type LibraryFileRow,
	type LibrarySummary,
	type RootFolderAnimeInfo,
	type RootFolders,
	summarizeLibraryFolders,
} from "../../lib/library-summary";
import type { FolderRule, FolderRuleInput, FolderRuleUpdate } from "../../lib/schemas/folder-rule";
import { EPISODE_SCAN_STATUSES, episodeInAirWindow, isMissingAiredEpisode, nextListEpisode } from "../../shared/episode-window";
import { completeActivity, pushNotice, upsertActivity } from "../activity";
import { loadIdPairs } from "../anilist/id-pairs";
import { displayTitleFromRow } from "../anilist/map";
import { type DatabaseClient, openServiceDatabaseReadonly } from "../db";
import { anime, appSetting, episodeFile, listEntry } from "../db/schema";
import { setAppNotice } from "../notice";
import { activeProvider } from "../providers";
import { loadAppSettings, patchAppSettings } from "../settings";
import { updateStep } from "../startup-status";
import type { AccountService } from "../stores";
import { carryOver, type IdPair, type Unresolved, withRuleService } from "./carry-over";
import { continueReadyEpisodes } from "./continue-ready";
import { fileMatchHits, readFileMatches, removeFileMatch, saveFileMatches } from "./file-matches";
import { hana, type LibraryWatchHandle, type ScanHit, type ScanProgress, type ScanResult } from "./hana-client";
import { dropRowsForNewFolder, filesUnderRootSql, pickNextEpisode, storedEpisode, writeScanRows } from "./library-rows";
import { ensureHanaStore, invalidateCandidateCache } from "./match";
import { refreshRelations } from "./relations";
import { applyFolderRulesToHits } from "./rule-hits";
import { withLiveProgress } from "./scan-progress";

let db: DatabaseClient | null = null;
// fallback poll is top-level only; deeper changes are caught by episode/manual scans
const LIBRARY_POLL_MS = 10 * 60_000;
const IGNORED_WATCH_FILES = /\.(jpe?g|png|webp|nfo|txt|srt|ass|ssa|idx|sub|part|tmp)$/i;
let libraryWatch: LibraryWatchHandle | null = null;
const dirtyPaths = new Set<string>();
let watchTimer: ReturnType<typeof setTimeout> | null = null;
let episodeScanTimer: ReturnType<typeof setInterval> | null = null;
const episodeScanStatus = new Set<string>(EPISODE_SCAN_STATUSES);
let scanTail: Promise<unknown> = Promise.resolve();
const libraryIndexListeners = new Set<() => void>();

export function subscribeLibraryIndex(listener: () => void): () => void {
	libraryIndexListeners.add(listener);
	return () => {
		libraryIndexListeners.delete(listener);
	};
}

function notifyLibraryIndex(): void {
	for (const listener of libraryIndexListeners) {
		listener();
	}
}

function totalChanges(database: DatabaseClient): number {
	const row = database.$client.prepare("select total_changes() as n").get() as { n: number } | undefined;
	return row?.n ?? 0;
}

export function initLibrary(database: DatabaseClient): void {
	db = database;
}

/** Gives the scanned titles without a folder one, and moves titles saved with a specials folder to the one with their regular episodes. */
function saveSeriesFolders(tx: Pick<DatabaseClient, "select" | "update">, scanned: ReadonlySet<number>): void {
	// rule targets must not claim the folder, or hana would title-match the folder's other files to them
	const ruled = new Set(ownFolderRules().map((rule) => rule.animeId));
	const titles = tx
		.select({ id: anime.id, folder: anime.folder })
		.from(anime)
		.all()
		.filter((row) => scanned.has(row.id) && !ruled.has(row.id) && mayImproveSeriesFolder(row.folder));
	if (titles.length === 0) {
		return;
	}
	const library = rootFolders();
	// neither may a file matched by hand: its folder is often a collection of other titles
	const byHand = inFileMatches(readFileMatches(tx));
	const files = Map.groupBy(
		tx
			.select({ animeId: episodeFile.animeId, path: episodeFile.path })
			.from(episodeFile)
			.all()
			.filter((file) => !byHand(file.path) && seriesFolderFromFile(file.path, library)),
		(file) => file.animeId,
	);
	for (const title of titles) {
		const folder = betterSeriesFolder(
			title.folder,
			(files.get(title.id) ?? []).map((file) => file.path),
		);
		if (folder) {
			tx.update(anime).set({ folder }).where(eq(anime.id, title.id)).run();
		}
	}
}

function applyScanHits(database: DatabaseClient, scannedRoots: string[], hits: ScanHit[], byHand: ReadonlySet<ScanHit>): void {
	const matched = hits.filter((hit) => hit.animeId > 0);
	const before = totalChanges(database);
	let scratch = 0;
	database.transaction((tx) => {
		scratch += writeScanRows(tx, scannedRoots, matched, () => totalChanges(database));
		saveSeriesFolders(tx, new Set(matched.filter((hit) => !byHand.has(hit)).map((hit) => hit.animeId)));
	});
	invalidateCandidateCache();
	if (totalChanges(database) - before - scratch > 0) {
		notifyLibraryIndex();
	}
}

function enqueueScan(work: () => Promise<{ files: number; matched: number }>): Promise<{ files: number; matched: number }> {
	const run = scanTail.then(work, work);
	scanTail = run.then(
		() => undefined,
		() => undefined,
	);
	return run;
}

function rootFolders() {
	return loadAppSettings().libraryFolders.filter((folder) => folder.path.length > 0);
}

function libraryRoots(): string[] {
	return rootFolders().map((folder) => folder.path);
}

/** One existsSync per root per pass: probing every folder of an unreachable NAS blocks for seconds each. */
function reachableRoots(roots: string[]): Set<string> {
	return new Set(roots.filter((root) => existsSync(root)));
}

function folderReachable(folder: string, roots: string[], reachable: Set<string>): boolean {
	const under = roots.filter((root) => pathUnderRoot(folder, root));
	return (under.length === 0 || under.some((root) => reachable.has(root))) && existsSync(folder);
}

function knownAnimeFolders(database: DatabaseClient): string[] {
	const settingsFolders = rootFolders();
	const library = settingsFolders.map((folder) => folder.path);
	const reachable = reachableRoots(library);
	const rows = database.select({ folder: anime.folder }).from(anime).all();
	const folders: string[] = [];
	for (const row of rows) {
		if (!row.folder) {
			continue;
		}
		if (isLibraryRoot(row.folder, library)) {
			continue;
		}
		if (library.length > 0 && !library.some((root) => pathUnderRoot(row.folder ?? "", root))) {
			continue;
		}
		if (library.some((root) => pathUnderRoot(root, row.folder ?? "") && !samePath(row.folder ?? "", root))) {
			continue;
		}
		if (!folderReachable(row.folder, library, reachable)) {
			continue;
		}
		if (isInMoviesFolder(row.folder, settingsFolders)) {
			continue;
		}
		folders.push(row.folder);
	}
	// a title's files can also sit outside its folder: specials next to "Season 1", a second copy, episodes a rule sent there
	const covered = insideAnyFolder(folders);
	const outside = new Set(
		database
			.selectDistinct({ path: episodeFile.path })
			.from(episodeFile)
			.all()
			.map((file) => file.path)
			.filter((path) => !covered(path))
			.map((path) => seriesFolderFromFile(path, settingsFolders)),
	);
	for (const folder of outside) {
		if (folder && folderReachable(folder, library, reachable)) {
			folders.push(folder);
		}
	}
	// no title owns a folder in there, so the whole library folder is checked
	const movies = settingsFolders.filter((folder) => folder.kind === "movies" && reachable.has(folder.path));
	return collapseRoots([...folders, ...movies.map((folder) => folder.path)]);
}

function samePath(left: string, right: string): boolean {
	return pathUnderRoot(left, right) && pathUnderRoot(right, left);
}

function collapseRoots(roots: string[]): string[] {
	const unique = [...new Set(roots)];
	return unique.filter((root) => !unique.some((other) => other !== root && pathUnderRoot(root, other)));
}

function isLibraryRoot(path: string, roots: string[]): boolean {
	return roots.some((root) => samePath(path, root));
}

/** For many files pass `folders`: reading them parses all settings. */
function seriesFolderFromFile(filePath: string, folders = rootFolders()): string | null {
	const parent = dirname(filePath);
	if (!parent || folders.some((folder) => samePath(parent, folder.path))) {
		return null;
	}
	if (!folders.some((folder) => pathUnderRoot(parent, folder.path)) || isInMoviesFolder(parent, folders)) {
		return null;
	}
	return parent;
}

export function assignAnimeFolderIfEmpty(database: DatabaseClient, animeId: number, filePath: string): void {
	const parent = seriesFolderFromFile(filePath);
	if (!parent) {
		return;
	}
	database
		.update(anime)
		.set({ folder: parent })
		.where(and(eq(anime.id, animeId), eq(anime.folder, "")))
		.run();
}

function pruneGone(database: DatabaseClient, gone: string[]): void {
	if (gone.length === 0) {
		return;
	}
	const before = totalChanges(database);
	database.transaction((tx) => {
		for (const root of gone) {
			tx.delete(episodeFile).where(filesUnderRootSql(root)).run();
		}
		const folders = tx.select({ id: anime.id, folder: anime.folder }).from(anime).all();
		for (const row of folders) {
			if (!row.folder || !gone.some((root) => pathUnderRoot(row.folder ?? "", root))) {
				continue;
			}
			tx.update(anime).set({ folder: "" }).where(eq(anime.id, row.id)).run();
		}
	});
	if (totalChanges(database) !== before) {
		notifyLibraryIndex();
	}
}

export async function scanLibrary(database: DatabaseClient = requiredDb()): Promise<{ files: number; matched: number }> {
	return enqueueScan(() => runScan(database, libraryRoots(), "full"));
}

export async function scanLibraryPaths(database: DatabaseClient, roots: string[]): Promise<{ files: number; matched: number }> {
	const existing = collapseRoots(roots.filter((root) => root.length > 0 && existsSync(root)));
	return enqueueScan(() => runScan(database, existing, "full"));
}

/** With the files next to it: some names only give an episode number when compared with their neighbours. */
function rescanFile(database: DatabaseClient, path: string): Promise<{ files: number; matched: number }> {
	return scanLibraryPaths(database, [seriesFolderFromFile(path) ?? path]);
}

/** The anime left the list, so it may no longer be matched by name. Rules, hand matches and its own folder still count: a rescan of its files decides. */
export function rescanFilesOf(database: DatabaseClient, animeId: number): void {
	invalidateCandidateCache();
	const library = rootFolders();
	const files = database.select({ path: episodeFile.path }).from(episodeFile).where(eq(episodeFile.animeId, animeId)).all();
	const roots = [...new Set(files.map((file) => seriesFolderFromFile(file.path, library) ?? file.path))];
	if (roots.length > 0) {
		void scanLibraryPaths(database, roots).catch(() => undefined);
	}
}

export async function loadLibrarySummary(database: DatabaseClient): Promise<LibrarySummary> {
	const folders = loadAppSettings().libraryFolders.map((folder) => ({
		path: folder.path,
		kind: folder.kind,
		missing: !existsSync(folder.path),
	}));
	const [files, seriesFolders] = await Promise.all([
		database.select({ path: episodeFile.path, animeId: episodeFile.animeId, episode: episodeFile.episode, size: episodeFile.size }).from(episodeFile),
		database.select({ id: anime.id, folder: anime.folder }).from(anime),
	]);
	const settings = loadAppSettings();
	// in a Movies folder only files count: a subfolder match from before the switch is not a title there
	const claimed = seriesFolders.filter((row) => row.folder && !isInMoviesFolder(row.folder, settings.libraryFolders));
	return summarizeLibraryFolders(folders, files, claimed);
}

function ignoredFolderPaths(): string[] {
	return loadAppSettings().ignoredFolders.map((folder) => folder.path);
}

function setIgnoredFolders(paths: string[]): void {
	patchAppSettings({ ignoredFolders: paths.map((path) => ({ path })) });
}

/** Series folders are direct children of a library root; anything else is rejected before touching the db. */
function isSeriesFolder(folder: string): boolean {
	return libraryRoots().some((root) => samePath(dirname(folder), root) && !samePath(folder, root));
}

function requireSeriesFolder(path: string): string {
	const folder = normalizeFolderPath(resolve(path));
	if (!isSeriesFolder(folder)) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Not a series folder of a library root" });
	}
	return folder;
}

/** Other anime lose `path` as their folder and every file row under it is dropped. */
function releaseFolder(database: DatabaseClient, path: string, keepAnimeId?: number): void {
	database.transaction((tx) => {
		for (const row of tx.select({ id: anime.id, folder: anime.folder }).from(anime).where(ne(anime.folder, "")).all()) {
			if (row.id !== keepAnimeId && samePath(row.folder, path)) {
				tx.update(anime).set({ folder: "" }).where(eq(anime.id, row.id)).run();
			}
		}
		tx.delete(episodeFile).where(filesUnderRootSql(path)).run();
	});
	invalidateCandidateCache();
}

/** Makes `animeId` the only owner of `path`. The caller rescans; hana pins files to the single candidate that holds the folder. */
function moveFolderToAnime(database: DatabaseClient, animeId: number, path: string): void {
	// these never depended on the anime's folder, and the next scan would only bring them back
	const byHand = inFileMatches(readFileMatches(database));
	const { libraryFolders } = loadAppSettings();
	database.transaction((tx) => {
		for (const row of tx.select({ id: anime.id, folder: anime.folder }).from(anime).where(ne(anime.folder, "")).all()) {
			if (row.id !== animeId && samePath(row.folder, path)) {
				tx.update(anime).set({ folder: "" }).where(eq(anime.id, row.id)).run();
			}
		}
		dropRowsForNewFolder(tx, animeId, path, (file) => byHand(file) || isInMoviesFolder(file, libraryFolders));
		tx.update(anime).set({ folder: path }).where(eq(anime.id, animeId)).run();
	});
	invalidateCandidateCache();
}

function ignorePath(path: string): void {
	const current = ignoredFolderPaths();
	if (!current.some((entry) => samePath(entry, path))) {
		setIgnoredFolders([...current, path]);
	}
}

function unignorePath(path: string): void {
	const current = ignoredFolderPaths();
	if (current.some((entry) => samePath(entry, path))) {
		setIgnoredFolders(current.filter((entry) => !samePath(entry, path)));
	}
}

/** The Folder field of an anime changed: the old folder is released, a new one is assigned and rescanned in the background. */
export function changeAnimeFolder(database: DatabaseClient, animeId: number, current: string, next: string): void {
	if (current && !samePath(current, next) && isSeriesFolder(current)) {
		releaseFolder(database, current, animeId);
	}
	// a root, parent or outside path is only stored on the anime; deleting rows under it would wipe other series
	if (next && isSeriesFolder(next)) {
		moveFolderToAnime(database, animeId, next);
		unignorePath(next);
		void scanLibraryPaths(database, [next])
			.then(notifyLibraryIndex)
			.catch(() => undefined);
	}
	notifyLibraryIndex();
}

export async function assignFolder(database: DatabaseClient, input: { path: string; animeId: number }): Promise<{ files: number; matched: number }> {
	const path = requireSeriesFolder(input.path);
	const known = database.select({ id: anime.id }).from(anime).where(eq(anime.id, input.animeId)).get();
	if (!known) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Anime is not cached" });
	}
	moveFolderToAnime(database, input.animeId, path);
	unignorePath(path);
	const result = await scanLibraryPaths(database, [path]);
	notifyLibraryIndex();
	return result;
}

export async function clearFolder(database: DatabaseClient, input: { path: string; ignore: boolean }): Promise<void> {
	const path = requireSeriesFolder(input.path);
	releaseFolder(database, path);
	if (input.ignore) {
		ignorePath(path);
	} else {
		await scanLibraryPaths(database, [path]);
	}
	notifyLibraryIndex();
}

export async function unignoreFolder(database: DatabaseClient, input: { path: string }): Promise<void> {
	const path = requireSeriesFolder(input.path);
	unignorePath(path);
	await scanLibraryPaths(database, [path]);
	notifyLibraryIndex();
}

/** Drops one owner from a folder without rescanning, so the chip stays gone until the user rematches. */
export function removeFolderOwner(database: DatabaseClient, input: { path: string; animeId: number }): void {
	const path = requireSeriesFolder(input.path);
	database.transaction((tx) => {
		const row = tx.select({ folder: anime.folder }).from(anime).where(eq(anime.id, input.animeId)).get();
		if (row && samePath(row.folder, path)) {
			tx.update(anime).set({ folder: "" }).where(eq(anime.id, input.animeId)).run();
		}
		tx.delete(episodeFile)
			.where(and(eq(episodeFile.animeId, input.animeId), filesUnderRootSql(path)))
			.run();
	});
	invalidateCandidateCache();
	notifyLibraryIndex();
}

export async function listRootFolders(database: DatabaseClient, rootInput: string): Promise<RootFolders> {
	const root = libraryRoots().find((entry) => samePath(entry, rootInput));
	if (!root) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Not a library root" });
	}
	const kind = libraryKindOf(root, loadAppSettings().libraryFolders);
	const base = { root, name: folderDisplayName(root), kind };
	if (!existsSync(root)) {
		return { ...base, missing: true, folders: [], files: [] };
	}
	const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
	const subdirs = entries.filter((entry) => entry.isDirectory()).map((entry) => join(root, entry.name));
	const ignored = ignoredFolderPaths();
	const loose =
		kind === "movies"
			? (await videoFilesUnder(root)).filter((path) => !ignored.some((folder) => isPathInsideFolder(path, folder) && !samePath(path, folder)))
			: withoutIgnoredFiles(
					entries.filter((entry) => entry.isFile() && isVideoFile(entry.name)).map((entry) => join(root, entry.name)),
					(path) => path,
				);
	const [files, animeFolders] = await Promise.all([
		database
			.select({ path: episodeFile.path, animeId: episodeFile.animeId, episode: episodeFile.episode, size: episodeFile.size })
			.from(episodeFile)
			.where(filesUnderRootSql(root)),
		database.select({ id: anime.id, folder: anime.folder }).from(anime).where(ne(anime.folder, "")),
	]);
	const info = await loadOwnerInfo(database, [...files.map((file) => file.animeId), ...animeFolders.map((row) => row.id)]);
	const folders = classifyRootFolders(subdirs, files, animeFolders, ignored, info, ownFolderRules());
	return {
		...base,
		missing: false,
		// a Movies folder has no series folders; ignored ones stay so they can be brought back
		folders: kind === "movies" ? folders.filter((row) => row.status === "ignored") : folders,
		files: classifyLibraryFiles(loose, files, readFileMatches(database), info, ignored),
	};
}

/** Every video file of one series folder with what it is matched to. */
export async function listFolderFiles(database: DatabaseClient, input: { path: string }): Promise<LibraryFileRow[]> {
	const folder = requireSeriesFolder(input.path);
	const paths = await videoFilesUnder(folder);
	const files = await database
		.select({ path: episodeFile.path, animeId: episodeFile.animeId, episode: episodeFile.episode, size: episodeFile.size })
		.from(episodeFile)
		.where(filesUnderRootSql(folder));
	const info = await loadOwnerInfo(
		database,
		files.map((file) => file.animeId),
	);
	return classifyLibraryFiles(paths, files, readFileMatches(database), info, ignoredFolderPaths());
}

/** Series or Movies: the folder is matched again under the new type in the background. */
export async function setLibraryKind(database: DatabaseClient, input: { root: string; kind: LibraryKind }): Promise<void> {
	const folders = loadAppSettings().libraryFolders;
	const root = folders.find((folder) => samePath(folder.path, input.root))?.path;
	if (!root) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Not a library root" });
	}
	if (input.kind === "movies") {
		await keepSingleFileFolders(database, root);
	}
	patchAppSettings({ libraryFolders: folders.map((folder) => (folder.path === root ? { ...folder, kind: input.kind } : folder)) });
	invalidateCandidateCache();
	notifyLibraryIndex();
	void scanLibraryPaths(database, [root])
		.then(notifyLibraryIndex)
		.catch((error) => log.warn("rescan after a library type change failed", error));
}

/**
 * In a Movies folder a subfolder's match no longer counts. Where the subfolder holds just one film the match is about that film,
 * so it moves to the file; a collection's match is dropped, since it is wrong for all but one of its files.
 */
async function keepSingleFileFolders(database: DatabaseClient, root: string): Promise<void> {
	const owners = database.select({ id: anime.id, folder: anime.folder, episodes: anime.episodes }).from(anime).where(ne(anime.folder, "")).all();
	const byFolder = Map.groupBy(
		owners.filter((row) => pathUnderRoot(row.folder, root) && !samePath(row.folder, root)),
		(row) => normalizeFolderPath(row.folder),
	);
	const moved: FileMatch[] = [];
	for (const [folder, [owner, ...others]] of byFolder) {
		const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
		const [only, ...rest] = entries.filter((entry) => entry.isFile() && isVideoFile(entry.name));
		if (!owner || others.length > 0 || !only || rest.length > 0) {
			continue;
		}
		const path = join(folder, only.name);
		const parsed = await hana.parse({ input: path, path: true }).catch(() => null);
		moved.push({ path, animeId: owner.id, episode: fileMatchEpisode(parsed?.episode ?? null, owner.episodes) });
	}
	const byHand = inFileMatches(readFileMatches(database));
	saveFileMatches(
		database,
		moved.filter((match) => !byHand(match.path)),
	);
}

async function videoFilesUnder(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { withFileTypes: true, recursive: true }).catch(() => []);
	return withoutIgnoredFiles(
		entries.filter((entry) => entry.isFile() && isVideoFile(entry.name)).map((entry) => join(entry.parentPath, entry.name)),
		(path) => path,
	);
}

/** Drops the files the user's ignore patterns cover. */
function withoutIgnoredFiles<T>(files: T[], pathOf: (file: T) => string): T[] {
	const roots = libraryRoots();
	const patterns = loadAppSettings().ignoredFilePatterns;
	return files.filter((file) => !isIgnoredFile(pathOf(file), roots, patterns));
}

function isVideoFile(path: string): boolean {
	return VIDEO_EXT.test(extname(path).slice(1));
}

async function requireLibraryFile(path: string): Promise<string> {
	const file = resolve(path);
	const inside = libraryRoots().some((root) => isPathInsideFolder(file, root));
	if (!inside || !isVideoFile(file) || !(await stat(file).catch(() => null))?.isFile()) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Not a video file of the library" });
	}
	return file;
}

/** Without `episode` the number comes from the file name or the last scan. */
export async function assignFile(database: DatabaseClient, input: { path: string; animeId: number; episode?: number }): Promise<{ files: number; matched: number }> {
	const path = await requireLibraryFile(input.path);
	const known = database.select({ episodes: anime.episodes }).from(anime).where(eq(anime.id, input.animeId)).get();
	if (!known) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Anime is not cached" });
	}
	const parsed = await hana.parse({ input: path, path: true }).catch(() => null);
	// a name without a number of its own: the last scan may have learned it from the files next to it
	const episode = parsed?.episode ?? storedEpisode(database, path)?.episode ?? null;
	saveFileMatches(database, [{ path, animeId: input.animeId, episode: input.episode ?? fileMatchEpisode(episode, known.episodes) }]);
	unignorePath(path);
	return scanLibraryPaths(database, [path]);
}

/** Scans leave an ignored file out. A hand match stays saved and counts again once the file is brought back. */
export async function setFileIgnored(database: DatabaseClient, input: { path: string; ignored: boolean }): Promise<void> {
	const path = await requireLibraryFile(input.path);
	if (input.ignored) {
		ignorePath(path);
	} else {
		unignorePath(path);
	}
	await rescanFile(database, path);
	notifyLibraryIndex();
}

/** Forgets the hand match; the rescan matches the file by its name again. */
export async function clearFileMatch(database: DatabaseClient, input: { path: string }): Promise<{ files: number; matched: number }> {
	const path = await requireLibraryFile(input.path);
	removeFileMatch(database, path);
	return rescanFile(database, path);
}

async function loadOwnerInfo(database: DatabaseClient, animeIds: number[]): Promise<Map<number, RootFolderAnimeInfo>> {
	const ids = [...new Set(animeIds)];
	const language = loadAppSettings().titleLanguage;
	const rows =
		ids.length === 0
			? []
			: await database
					.select({ id: anime.id, title: anime.title, titles: anime.titles, coverUrl: anime.coverUrl, episodes: anime.episodes, listed: listEntry.animeId })
					.from(anime)
					.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
					.where(inArray(anime.id, ids));
	return new Map<number, RootFolderAnimeInfo>(
		rows.map((row) => [row.id, { title: displayTitleFromRow(row.title, row.titles, language), coverUrl: row.coverUrl, episodes: row.episodes, onList: row.listed != null }]),
	);
}

function ruleTitle(database: DatabaseClient, animeId: number): string {
	const row = database.select({ title: anime.title, titles: anime.titles }).from(anime).where(eq(anime.id, animeId)).get();
	if (!row) {
		throw new TRPCError({ code: "BAD_REQUEST", message: "Anime is not cached" });
	}
	return displayTitleFromRow(row.title, row.titles, loadAppSettings().titleLanguage);
}

/** Changes a rule in its place: the first rule that covers a file wins, so the order has to stay. */
export async function updateFolderRule(database: DatabaseClient, input: FolderRuleUpdate): Promise<void> {
	const title = ruleTitle(database, input.animeId);
	const rules = loadAppSettings().folderRules;
	const rule = rules.find((entry) => entry.id === input.id);
	if (!rule) {
		throw new TRPCError({ code: "NOT_FOUND", message: "The rule was removed" });
	}
	patchAppSettings({ folderRules: rules.map((entry) => (entry.id === input.id ? { ...entry, ...input, title } : entry)) });
	await scanLibraryPaths(database, [rule.path]);
	notifyLibraryIndex();
}

export async function addFolderRule(database: DatabaseClient, input: FolderRuleInput): Promise<{ files: number; matched: number }> {
	const path = requireSeriesFolder(input.path);
	const title = ruleTitle(database, input.animeId);
	patchAppSettings({ folderRules: [...loadAppSettings().folderRules, { ...input, path, id: randomUUID(), title, service: activeProvider().service }] });
	const result = await scanLibraryPaths(database, [path]);
	notifyLibraryIndex();
	return result;
}

export async function removeFolderRule(database: DatabaseClient, input: { id: string }): Promise<void> {
	const rules = loadAppSettings().folderRules;
	const rule = rules.find((entry) => entry.id === input.id);
	if (!rule) {
		return;
	}
	patchAppSettings({ folderRules: rules.filter((entry) => entry.id !== input.id) });
	await scanLibraryPaths(database, [rule.path]);
	notifyLibraryIndex();
}

/** All services keep their rules in one list, but a rule's anime number only means something on its own service. */
function ownFolderRules(): FolderRule[] {
	const { service } = activeProvider();
	return loadAppSettings().folderRules.filter((rule) => !rule.service || rule.service === service);
}

/** Rules whose anime is cached; a missing row would fail the episode_file foreign key and abort the whole scan. */
export function activeFolderRules(database: DatabaseClient): RuleFields[] {
	const rules = ownFolderRules();
	if (rules.length === 0) {
		return [];
	}
	const ids = [...new Set(rules.map((rule) => rule.animeId))];
	const lengths = new Map(
		database
			.select({ id: anime.id, episodes: anime.episodes })
			.from(anime)
			.where(inArray(anime.id, ids))
			.all()
			.map((row) => [row.id, row.episodes]),
	);
	return rules.filter((rule) => lengths.has(rule.animeId)).map((rule) => ({ ...rule, episodes: lengths.get(rule.animeId) }));
}

export async function scanAvailableEpisodes(database: DatabaseClient = requiredDb()): Promise<{ files: number; matched: number }> {
	if (hasIndexedLibrary(database) && unscannedRoots(database).length === 0) {
		return scanLibraryQuick(database);
	}
	return scanLibrary(database);
}

const SCANNED_ROOTS_KEY = "library_scanned_roots";

function readScannedRoots(database: DatabaseClient): string[] {
	const row = database.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, SCANNED_ROOTS_KEY)).get();
	try {
		const stored: unknown = JSON.parse(row?.value ?? "[]");
		return Array.isArray(stored) ? stored.filter((path) => typeof path === "string") : [];
	} catch {
		return [];
	}
}

/** Reachable library folders `catchUpLibrary` has not scanned on this service. Their files cannot tell: a new episode is matched without a full scan. */
function unscannedRoots(database: DatabaseClient): string[] {
	const scanned = readScannedRoots(database);
	return libraryRoots().filter((root) => !scanned.some((entry) => samePath(entry, root)) && existsSync(root));
}

function rememberScannedRoots(database: DatabaseClient, scanned: readonly string[]): void {
	// a folder taken out of the library is forgotten, so it is scanned again when it comes back
	const before = readScannedRoots(database);
	const value = JSON.stringify(libraryRoots().filter((root) => [...before, ...scanned].some((entry) => samePath(entry, root))));
	database.insert(appSetting).values({ key: SCANNED_ROOTS_KEY, value }).onConflictDoUpdate({ target: appSetting.key, set: { value } }).run();
}

// asked once per start: most titles that stay unknown have no page on the other service
const askedIds = new Set<string>();

/** Numbers AniList knows for titles that were stored without them. */
async function idPairsFor(service: AccountService, unresolved: readonly Unresolved[]): Promise<IdPair[]> {
	const asked = unresolved.filter((title) => !askedIds.has(`${title.service}:${title.id}`));
	const idsOf = (source: AccountService) => [...new Set(asked.filter((title) => title.service === source).map((title) => title.id))];
	try {
		const pairs = [...(await loadIdPairs("anilist", idsOf("anilist"))), ...(service === "kitsu" ? [] : await loadIdPairs("myanimelist", idsOf("myanimelist")))];
		for (const title of asked) {
			askedIds.add(`${title.service}:${title.id}`);
		}
		return pairs;
	} catch (error) {
		log.warn("could not look up titles of another service", error);
		return [];
	}
}

/** Takes over folders, rules and hand matches of the other services. */
function carryOverLibrary(database: DatabaseClient, pairs: readonly IdPair[]) {
	const { service } = activeProvider();
	const databases = (["anilist", "myanimelist", "kitsu"] as const).flatMap((name) => {
		const db = name === service ? database : openServiceDatabaseReadonly(name);
		return db ? [{ service: name, db }] : [];
	});
	const others = databases.filter((entry) => entry.service !== service);
	const { folderRules, titleLanguage } = loadAppSettings();
	const rules = withRuleService(folderRules, databases, service);
	const carried = carryOver({ service, db: database }, others, rules, titleLanguage, pairs);
	if (carried.rules.length > rules.length || folderRules.some((rule) => !rule.service)) {
		patchAppSettings({ folderRules: carried.rules });
	}
	return carried;
}

/** Takes over what it can, then scans the library folders not scanned on this service yet, or all of them when something was taken over. */
async function carryOverAndScan(database: DatabaseClient, pairs: readonly IdPair[] = []): Promise<{ unresolved: Unresolved[]; unchecked: number[] }> {
	let missing: { unresolved: Unresolved[]; unchecked: number[] } = { unresolved: [], unchecked: [] };
	await enqueueScan(async () => {
		let changed = false;
		try {
			const carried = carryOverLibrary(database, pairs);
			changed = carried.paths.length > 0;
			missing = carried;
		} catch (error) {
			// the scan does not need it, e.g. when another service's database is damaged
			log.warn("could not take over matches of another service", error);
		}
		if (changed) {
			invalidateCandidateCache();
			notifyLibraryIndex();
		}
		// a new rule or folder also changes what the title's files in other folders match
		const result = await runScan(database, changed ? libraryRoots() : unscannedRoots(database), "full");
		rememberScannedRoots(database, result.scannedRoots);
		return result;
	});
	return missing;
}

/**
 * The quick scan only checks folders it already knows, so a service used for the first time would never see the library.
 * Runs once the list is there, because files are matched to it. What needs the network comes second, so the library does not wait for it.
 */
export async function catchUpLibrary(database: DatabaseClient = requiredDb()): Promise<void> {
	if (!loadAppSettings().onboardingComplete) {
		return;
	}
	try {
		const provider = activeProvider();
		const first = await carryOverAndScan(database);
		const pairs = await idPairsFor(provider.service, first.unresolved);
		const load = async (ids: readonly number[]) => {
			let loaded = 0;
			for (const id of ids) {
				// one that fails is tried again after the next sync
				loaded += await provider.ensureAnime(database, id).then(
					() => 1,
					() => 0,
				);
			}
			return loaded > 0;
		};
		if ((await load(first.unchecked)) || pairs.length > 0) {
			const second = await carryOverAndScan(database, pairs);
			// titles only found with the numbers from AniList
			if (await load(second.unchecked.filter((id) => !first.unchecked.includes(id)))) {
				await carryOverAndScan(database, pairs);
			}
		}
	} catch (error) {
		log.error("first library scan failed", error);
	}
}

export function hasIndexedLibrary(database: DatabaseClient = requiredDb()): boolean {
	return knownAnimeFolders(database).length > 0;
}

export async function scanLibraryQuick(database: DatabaseClient = requiredDb()): Promise<{ files: number; matched: number }> {
	return enqueueScan(async () => {
		const folders = knownAnimeFolders(database);
		if (folders.length === 0) {
			return { files: 0, matched: 0 };
		}
		return runScan(database, folders, "quick");
	});
}

export async function runStartupScan(): Promise<void> {
	try {
		if (!hasIndexedLibrary() || !loadAppSettings().onboardingComplete) {
			return;
		}
		await scanLibraryQuick();
	} catch (error) {
		log.error("startup scan failed", error);
	}
}

/** The scanner is done; its last progress may have been dropped, so this also completes the count. */
function showSaving(files: number): void {
	const title = t("main.library.savingMatches");
	setAppNotice(title, { toast: false, busy: true });
	upsertActivity({ source: "library-scan", title, body: t("main.library.files", { count: files }) });
	updateStep("library", { label: `${t("main.startup.checkingLibrary")} · ${t("main.startup.saving")}`, detail: `${files} / ${files}`, progress: 1 });
}

function onScanProgress(kind: "full" | "quick", progress: ScanProgress): void {
	const prefix = kind === "quick" ? t("main.library.checkingFolders") : t("main.library.scanningLibrary");
	if (progress.phase === "walk") {
		const title = t(kind === "quick" ? "main.library.checkingFoldersProgress" : "main.library.scanningLibraryProgress", { count: progress.files });
		setAppNotice(title, { toast: false, busy: true });
		upsertActivity({ source: "library-scan", title: prefix, body: t("main.library.files", { count: progress.files }) });
		updateStep("library", { detail: t("main.library.files", { count: progress.files }) });
		return;
	}
	if (progress.phase === "match") {
		const total = progress.total > 0 ? progress.total : progress.files;
		const seen = progress.total > 0 ? progress.files : progress.hits;
		const title = t("main.library.matchingProgress", { seen, total });
		setAppNotice(title, { toast: false, busy: true });
		upsertActivity({
			source: "library-scan",
			title: t("main.library.matchingTitles"),
			body: t("main.library.matchBody", { seen, total, hits: progress.hits }),
		});
		updateStep("library", {
			label: `${t("main.startup.checkingLibrary")} · ${t("main.startup.matching")}`,
			detail: `${seen} / ${total}`,
			progress: total > 0 ? seen / total : undefined,
		});
	}
}

function announceContinueEpisodes(database: DatabaseClient, hits: ScanHit[]): void {
	const ids = [...new Set(hits.map((hit) => hit.animeId).filter((id) => id > 0))];
	if (ids.length === 0) {
		return;
	}
	const files = database.select({ animeId: episodeFile.animeId, episode: episodeFile.episode }).from(episodeFile).where(inArray(episodeFile.animeId, ids)).all();
	const onDisk = new Map<number, Set<number>>();
	for (const file of files) {
		const episodes = onDisk.get(file.animeId);
		if (episodes) {
			episodes.add(file.episode);
			continue;
		}
		onDisk.set(file.animeId, new Set([file.episode]));
	}
	const now = Date.now();
	const rows = database
		.select({
			animeId: listEntry.animeId,
			episodesWatched: listEntry.episodesWatched,
			status: listEntry.status,
			title: anime.title,
			lastAiredEpisode: anime.lastAiredEpisode,
			nextAiringAt: anime.nextAiringAt,
		})
		.from(listEntry)
		.innerJoin(anime, eq(anime.id, listEntry.animeId))
		.where(inArray(listEntry.animeId, ids))
		.all();
	const nextByAnime = new Map<number, number>();
	const titles = new Map<number, string>();
	for (const row of rows) {
		if (!episodeScanStatus.has(row.status) || !episodeInAirWindow(row, now)) {
			continue;
		}
		nextByAnime.set(row.animeId, nextListEpisode(row.episodesWatched));
		titles.set(row.animeId, row.title);
	}
	for (const hit of continueReadyEpisodes(hits, onDisk, nextByAnime)) {
		pushNotice({
			source: "episode-ready",
			title: titles.get(hit.animeId) ?? t("main.library.newEpisode"),
			body: t("main.library.episode", { episode: hit.episode }),
			target: { action: "play", animeId: hit.animeId, episode: hit.episode },
		});
	}
}

async function runScan(database: DatabaseClient, roots: string[], kind: "full" | "quick" | "watch"): Promise<{ files: number; matched: number; scannedRoots: string[] }> {
	const existing = roots.filter((root) => existsSync(root));
	if (existing.length === 0) {
		return { files: 0, matched: 0, scannedRoots: [] };
	}
	const settings = loadAppSettings();
	await refreshRelations(database, activeProvider().relationsColumn);
	await ensureHanaStore(database);
	if (kind !== "watch") {
		const title = kind === "quick" ? t("main.library.checkingKnownFolders") : t("main.library.scanningLibraryDots");
		setAppNotice(title, { toast: false, busy: true });
		upsertActivity({
			source: "library-scan",
			title: kind === "quick" ? t("main.library.checkingFolders") : t("main.library.scanningLibrary"),
			body: t("main.library.starting"),
		});
	}
	try {
		const input = { roots: existing, threshold: settings.fileSizeThreshold };
		const result =
			kind === "watch"
				? await hana.scan(input)
				: await withLiveProgress<ScanProgress, ScanResult>(
						(report) => hana.scan(input, report),
						(progress) => onScanProgress(kind, progress),
					);
		if (kind !== "watch") {
			showSaving(result.files);
		}
		// dropped before apply so the scan_keep cleanup also clears stale rows under ignored folders
		const rules = activeFolderRules(database);
		const kept = <T extends { path: string }>(found: T[]) => withoutIgnoredFiles(found, (hit) => hit.path);
		const byHand = kept(await fileMatchHits(database, result.scannedRoots, ignoredFolderPaths()));
		const hits = withFileMatches(await applyFolderRulesToHits(rules, kept(dropIgnoredHits([...result.hits, ...result.unmatched], ignoredFolderPaths()))), byHand);
		if (kind === "watch") {
			announceContinueEpisodes(database, hits);
		}
		applyScanHits(database, result.scannedRoots, hits, new Set(byHand));
		if (kind !== "watch") {
			const detail = t("main.library.scanBody", { count: result.files, hits: hits.length });
			const title = t("main.library.scanSummary", { detail });
			setAppNotice(title, { toast: false, busy: false });
			completeActivity({
				source: "library-scan",
				title: t("main.library.scanTitle"),
				body: detail,
				status: "ok",
			});
		}
		return { files: result.files, matched: hits.length, scannedRoots: result.scannedRoots };
	} catch (error) {
		if (kind !== "watch") {
			const title = t("main.library.scanFailed");
			setAppNotice(title, { toast: false, busy: false });
			completeActivity({ source: "library-scan", title: t("main.library.scanTitle"), body: t("main.library.failed"), status: "error", target: { action: "librarySettings" } });
		}
		throw error;
	}
}

async function seriesFolder(database: DatabaseClient, animeId: number): Promise<string> {
	const rows = await database.select({ folder: anime.folder }).from(anime).where(eq(anime.id, animeId)).limit(1);
	const folder = rows[0]?.folder ?? "";
	// left over from when the library folder was a Series one
	return folder && isInMoviesFolder(folder, loadAppSettings().libraryFolders) ? "" : folder;
}

export async function listEpisodes(database: DatabaseClient, animeId: number): Promise<Array<{ episode: number; path: string }>> {
	const [folder, rows] = await Promise.all([
		seriesFolder(database, animeId),
		database
			.select({
				episode: episodeFile.episode,
				path: episodeFile.path,
			})
			.from(episodeFile)
			.where(eq(episodeFile.animeId, animeId)),
	]);
	return sortEpisodeFiles(rows, folder);
}

/** Library files of one anime with the release group and resolution stored at scan time. */
export async function listEpisodeFiles(
	database: DatabaseClient,
	animeId: number,
): Promise<Array<{ episode: number; path: string; name: string; group: string; resolution: string }>> {
	const [folder, rows] = await Promise.all([
		seriesFolder(database, animeId),
		database
			.select({ episode: episodeFile.episode, path: episodeFile.path, group: episodeFile.releaseGroup, resolution: episodeFile.resolution })
			.from(episodeFile)
			.where(eq(episodeFile.animeId, animeId)),
	]);
	return sortEpisodeFiles(rows, folder).map((row) => ({ ...row, name: basename(row.path) }));
}

async function findEpisodePath(database: DatabaseClient, animeId: number, episode: number): Promise<string | null> {
	const [folder, indexed] = await Promise.all([
		seriesFolder(database, animeId),
		database
			.select({ path: episodeFile.path, episode: episodeFile.episode })
			.from(episodeFile)
			.where(and(eq(episodeFile.animeId, animeId), eq(episodeFile.episode, episode))),
	]);
	const found = sortEpisodeFiles(indexed, folder).find((file) => existsSync(file.path));
	if (found) {
		return found.path;
	}
	if (!folder || !existsSync(folder)) {
		return null;
	}
	try {
		await ensureHanaStore(database);
		return await hana.findEpisode({
			folder,
			episode,
			threshold: loadAppSettings().fileSizeThreshold,
			animeId,
		});
	} catch {
		return null;
	}
}

export async function playEpisode(database: DatabaseClient, animeId: number, episode: number): Promise<{ ok: boolean; path: string | null }> {
	const path = await findEpisodePath(database, animeId, episode);
	if (!path) {
		return { ok: false, path: null };
	}
	void shell.openPath(path);
	return { ok: true, path };
}

export async function playNext(database: DatabaseClient, animeId: number, afterEpisode?: number): Promise<{ ok: boolean; path: string | null; episode: number | null }> {
	const next = await pickNextEpisode(database, animeId, afterEpisode);
	const { episode } = next;
	const played = await playEpisode(database, animeId, episode);
	if (!played.ok) {
		const title = t("main.library.couldNotFindEpisode", { episode });
		setAppNotice(title);
		pushNotice({
			source: "play-next",
			title: next.title ?? t("main.library.playNext"),
			body: title,
			target: { action: "openTitle", animeId, episode },
		});
	}
	return { ...played, episode };
}

export async function playRandom(database: DatabaseClient, animeId: number): Promise<{ ok: boolean; path: string | null; episode: number | null }> {
	const rows = await listEpisodes(database, animeId);
	if (rows.length === 0) {
		return { ok: false, path: null, episode: null };
	}
	const pick = rows[Math.floor(Math.random() * rows.length)];
	const played = await playEpisode(database, animeId, pick.episode);
	return { ...played, episode: pick.episode };
}

export async function restartLibraryWatch(): Promise<void> {
	stopLibraryWatch();
	if (!db) {
		return;
	}
	restartEpisodeScan();
	const settings = loadAppSettings();
	if (!settings.realtimeMonitor) {
		return;
	}
	const roots = settings.libraryFolders.map((folder) => folder.path).filter((path) => existsSync(path));
	if (roots.length === 0) {
		return;
	}
	libraryWatch = hana.watch(roots, LIBRARY_POLL_MS, (event) => {
		if (event.kind !== "change") {
			log.warn(`library watch ${event.kind}`, event.root, event.reason);
			return;
		}
		const changed = event.paths.filter((path) => !IGNORED_WATCH_FILES.test(path));
		if (changed.length === 0) {
			return;
		}
		for (const path of changed) {
			dirtyPaths.add(path);
		}
		if (watchTimer) {
			clearTimeout(watchTimer);
		}
		watchTimer = setTimeout(() => {
			watchTimer = null;
			void flushWatch();
		}, 2000);
	});
}

function classifyWatchPath(full: string, roots: string[]): { gone?: string; scan?: string } {
	try {
		const info = statSync(full);
		if (info.isDirectory()) {
			return { scan: full };
		}
		if (!isVideoFile(full)) {
			return {};
		}
		const parent = dirname(full);
		if (isLibraryRoot(parent, roots)) {
			return { scan: full };
		}
		return { scan: parent };
	} catch (error) {
		// only a real "not found" under a reachable root is a delete; EBUSY/EACCES or a dropped NAS mount must not unlink folders
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
			return {};
		}
		const root = roots.find((entry) => pathUnderRoot(full, entry));
		if (root && !existsSync(root)) {
			return {};
		}
		return { gone: full };
	}
}

async function flushWatch(): Promise<void> {
	const database = db;
	if (!database) {
		return;
	}
	const pending = [...dirtyPaths];
	dirtyPaths.clear();
	if (pending.length === 0) {
		return;
	}
	const roots = libraryRoots();
	const gone: string[] = [];
	const scan: string[] = [];
	for (const path of pending) {
		const next = classifyWatchPath(path, roots);
		if (next.gone) {
			gone.push(next.gone);
		}
		if (next.scan) {
			scan.push(next.scan);
		}
	}
	pruneGone(database, gone);
	const folders = collapseRoots(scan.filter((path) => existsSync(path)));
	if (folders.length === 0) {
		return;
	}
	await enqueueScan(() => runScan(database, folders, "watch")).catch((error) => {
		// keep the paths so the next watch event retries them
		log.warn("library watch scan failed", error);
		for (const path of pending) {
			dirtyPaths.add(path);
		}
	});
}

function dueEpisodeFolders(database: DatabaseClient, now: number): string[] {
	const rows = database
		.select({
			animeId: anime.id,
			folder: anime.folder,
			episodesWatched: listEntry.episodesWatched,
			lastAiredEpisode: anime.lastAiredEpisode,
			nextAiringAt: anime.nextAiringAt,
		})
		.from(listEntry)
		.innerJoin(anime, eq(anime.id, listEntry.animeId))
		.where(inArray(listEntry.status, [...EPISODE_SCAN_STATUSES]))
		.all();
	if (rows.length === 0) {
		return [];
	}
	const files = database
		.select({ animeId: episodeFile.animeId, episode: episodeFile.episode })
		.from(episodeFile)
		.where(
			inArray(
				episodeFile.animeId,
				rows.map((row) => row.animeId),
			),
		)
		.all();
	const onDisk = new Map<number, number[]>();
	for (const file of files) {
		const episodes = onDisk.get(file.animeId);
		if (episodes) {
			episodes.push(file.episode);
			continue;
		}
		onDisk.set(file.animeId, [file.episode]);
	}
	const roots = libraryRoots();
	const reachable = reachableRoots(roots);
	const folders: string[] = [];
	for (const row of rows) {
		if (!row.folder || isLibraryRoot(row.folder, roots) || !folderReachable(row.folder, roots, reachable)) {
			continue;
		}
		if (!isMissingAiredEpisode({ ...row, indexedEpisodes: onDisk.get(row.animeId) ?? [] }, now)) {
			continue;
		}
		folders.push(row.folder);
	}
	return collapseRoots(folders);
}

async function scanDueEpisodes(): Promise<void> {
	const database = db;
	if (!database) {
		return;
	}
	const folders = dueEpisodeFolders(database, Date.now());
	if (folders.length === 0) {
		return;
	}
	await enqueueScan(() => runScan(database, folders, "watch")).catch(() => undefined);
}

function restartEpisodeScan(): void {
	if (episodeScanTimer) {
		clearInterval(episodeScanTimer);
		episodeScanTimer = null;
	}
	if (!db) {
		return;
	}
	const settings = loadAppSettings();
	if (!settings.episodeScanEnabled) {
		return;
	}
	const intervalMs = settings.episodeScanIntervalMinutes * 60 * 1000;
	episodeScanTimer = setInterval(() => {
		void scanDueEpisodes();
	}, intervalMs);
}

export function stopLibraryWatch(): void {
	libraryWatch?.close();
	libraryWatch = null;
	dirtyPaths.clear();
	if (watchTimer) {
		clearTimeout(watchTimer);
		watchTimer = null;
	}
}

function requiredDb(): DatabaseClient {
	if (!db) {
		throw new Error("Library database is not initialized");
	}
	return db;
}

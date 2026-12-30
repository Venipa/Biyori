import { realpath } from "node:fs/promises";
import { logger } from "@biyori/logger";
import { normalizeTitle } from "@biyori/recognition";
import { t } from "@biyori/translations/i18n";
import { observable } from "@trpc/server/observable";
import { eq } from "drizzle-orm";
import { parseStoredTitles, titleStrings } from "../../lib/anime-titles";
import { findFileMatch } from "../../lib/file-matches";
import { libraryAllows, sameFolderPath } from "../../lib/folder-path";
import { applyFolderRules } from "../../lib/folder-rules";
import type { AppSettings } from "../../lib/schemas/app-settings";
import { joinTitleList, splitTitleList } from "../../lib/split-title-list";
import { pushNotice } from "../activity";
import { readAnilistAuth } from "../anilist/store";
import type { DatabaseClient } from "../db";
import { anime } from "../db/schema";
import { activeService } from "../lib/app-paths";
import { setAppNotice } from "../notice";
import { activeProvider } from "../providers";
import { loadAppSettings, subscribeSettings } from "../settings";
import { syncDiscordPresence } from "../share/discord";
import { setNowPlayingForHttp } from "../share/http";
import { setNowPlayingForWebhook } from "../share/webhook";
import { accountKey, credentialsStore } from "../stores";
import { rememberPlaybackApplied, wasPlaybackApplied } from "./applied-playback";
import { type PlayerLink, type PlayerProgress, playedPercent, readPlayerProgress, samePlaybackFile } from "./connections";
import { getNowPlayingMedia } from "./detect";
import { readFileMatches } from "./file-matches";
import { hana } from "./hana-client";
import { activeFolderRules, assignAnimeFolderIfEmpty, assignFile } from "./library";
import { storedEpisode } from "./library-rows";
import { type Candidate, ensureHanaStore, invalidateCandidateCache, loadCandidates, matchById, namesFrom, similarParsed } from "./match";
import { offListTitle } from "./off-list";
import { parsePlayback } from "./parse";
import { enqueueUpdate, initQueueFlush } from "./queue";
import { redirectEpisode, refreshRelations } from "./relations";
import { followForSkipping, playbackSections, stepSkipping, stopSkipping } from "./skip";
import {
	becameDue,
	canApplyProgress,
	isSkipAhead,
	isWaitingForExit,
	progressPayload,
	unrecognizedNotice,
	updateDue,
	updateStillFor,
	watchGapSeconds,
	withAppliedProgress,
} from "./tracker-progress";
import type { MatchedAnime, NowPlayingMedia, NowPlayingSnapshot, NowPlayingUser, PendingConfirm } from "./types";

/** clockOnly: only the countdown or playback position moved (every second); the tray and webhook ignore those */
type Listener = (snapshot: NowPlayingSnapshot, clockOnly: boolean) => void;

const IDLE: NowPlayingSnapshot = {
	media: null,
	parsed: null,
	match: null,
	unrecognized: false,
	offList: null,
	similar: [],
	delayRemainingSeconds: 0,
	playback: null,
	pendingConfirm: null,
	waitingForExit: false,
	startedAt: null,
	progressRevision: 0,
	user: { name: "", provider: "anilist" },
};

function idleSnapshot(user: NowPlayingUser): NowPlayingSnapshot {
	return { ...IDLE, progressRevision, user };
}

function applyRedirect(match: MatchedAnime, episode: number, candidates: Candidate[]): { match: MatchedAnime; episode: number } {
	const redirected = redirectEpisode(match, episode);
	if (redirected.id === match.id) {
		return { match, episode: redirected.episode };
	}
	const target = matchById(redirected.id, candidates);
	// target unknown: keep the file's own number rather than renumbering it onto `match`
	return target ? { match: target, episode: redirected.episode } : { match, episode };
}

async function resolveNowPlayingUser(): Promise<NowPlayingUser> {
	const service = activeService();
	if (service === "anilist") {
		return { name: readAnilistAuth()?.username ?? "", provider: "anilist" };
	}
	const active = credentialsStore.get("activeAccount");
	return { name: (active && credentialsStore.get("tokens")?.[accountKey(active)]?.username) || "", provider: service };
}

let db: DatabaseClient | null = null;
let snapshot: NowPlayingSnapshot = IDLE;
let tickInFlight = false;
const TRACKER_START_DELAY_MS = 2000;

let pollTimer: ReturnType<typeof setInterval> | null = null;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let startTimer: ReturnType<typeof setTimeout> | null = null;
let delayElapsedSeconds = 0;
let delayLastTickAt = 0;
let sessionStartedAt = 0;
let lastFingerprint = "";
let lastMediaIdentity = "";
let fileEpisode: number | null = null;
let forceRematch = false;
let appliedFingerprint = "";
let progressRevision = 0;
let pending: PendingConfirm | null = null;
let pendingExit: PendingConfirm | null = null;
let boundMatch: { identity: string; animeId: number } | null = null;
const listeners = new Set<Listener>();

function emit(next: NowPlayingSnapshot, clockOnly = false): void {
	snapshot = next;
	setNowPlayingForHttp(next);
	if (!clockOnly) {
		// the webhook debounce restarts on every call; per-second clock updates would keep it from ever settling
		setNowPlayingForWebhook(next);
	}
	for (const listener of listeners) {
		listener(snapshot, clockOnly);
	}
}

/** Progress from the last poll (file already checked) and from a player that pushes changes. */
let polledProgress: PlayerProgress | null = null;
let live: { address: string; link: PlayerLink | null; progress: PlayerProgress | null } | null = null;
let clockTimer: ReturnType<typeof setInterval> | null = null;

function stopLive(): void {
	stopSkipping();
	live?.link?.stop();
	live = null;
	polledProgress = null;
}

function ensureLive(hit: Awaited<ReturnType<typeof readPlayerProgress>>): void {
	if (!hit?.connection.watch || live?.address === hit.address) {
		return;
	}
	live?.link?.stop();
	const entry: NonNullable<typeof live> = { address: hit.address, link: null, progress: hit.progress };
	entry.link = hit.connection.watch(
		hit.address,
		(progress) => {
			entry.progress = progress;
			if (live === entry) {
				stepSkipping(progress, loadAppSettings());
				clockStep();
			}
		},
		() => {
			if (live === entry) {
				stopSkipping();
				live = null;
			}
		},
	);
	live = entry;
}

function currentProgress(media: NowPlayingMedia): PlayerProgress | null {
	if (live?.progress && samePlaybackFile(live.progress.filePath, media.filePath)) {
		return live.progress;
	}
	return polledProgress;
}

/** Adds the time since the last step when it counts: player in focus (if required) and not paused. */
function advanceClock(now: number, media: NowPlayingMedia, settings: AppSettings, progress: PlayerProgress | null): void {
	const isActive = (!settings.playerMustBeInFocus || media.foreground) && !progress?.paused;
	if (isActive && delayLastTickAt > 0) {
		delayElapsedSeconds += watchGapSeconds(now, delayLastTickAt, settings.mediaDetectionInterval);
	}
	delayLastTickAt = now;
}

function evaluateRule(
	settings: AppSettings,
	progress: PlayerProgress | null,
	applied: boolean,
	filePath: string | null,
): Pick<NowPlayingSnapshot, "delayRemainingSeconds" | "playback"> {
	const percent = progress ? playedPercent(progress) : null;
	const played = percent != null && progress?.duration ? { percent, duration: progress.duration } : null;
	const rule = updateDue({
		rule: settings.updateRule,
		percent: settings.updatePercent,
		delaySeconds: settings.recognitionDelaySeconds,
		elapsedSeconds: delayElapsedSeconds,
		played,
	});
	const remaining = applied ? 0 : rule.remainingSeconds;
	const playback =
		played && progress?.position != null
			? {
					position: Math.floor(progress.position),
					duration: played.duration,
					paused: progress.paused,
					targetPercent: settings.updateRule === "percent" && remaining > 0 ? settings.updatePercent : null,
					sections: playbackSections(filePath),
				}
			: null;
	return { delayRemainingSeconds: remaining, playback };
}

/** Between polls: moves the countdown and position every second (and at once on a pushed change); hands over to a full tick when the update is due. */
function clockStep(): void {
	const media = snapshot.media;
	const parsed = snapshot.parsed;
	if (!db || tickInFlight || !media || !parsed || !lastFingerprint || pending) {
		return;
	}
	const settings = loadAppSettings();
	const progress = currentProgress(media);
	advanceClock(Date.now(), media, settings, progress);
	const applyKey = snapshot.match && parsed.episode != null ? `${lastFingerprint}|${snapshot.match.id}|${parsed.episode}` : lastFingerprint;
	const next = evaluateRule(settings, progress, appliedFingerprint === applyKey, media.filePath);
	if (
		next.delayRemainingSeconds === snapshot.delayRemainingSeconds &&
		next.playback?.position === snapshot.playback?.position &&
		next.playback?.paused === snapshot.playback?.paused &&
		next.playback?.sections === snapshot.playback?.sections
	) {
		return;
	}
	const due = becameDue(snapshot.delayRemainingSeconds, next.delayRemainingSeconds);
	emit({ ...snapshot, ...next }, true);
	if (due && snapshot.match) {
		void tick();
	}
}

function fingerprint(media: NowPlayingMedia, episode: number | null): string {
	return `${media.player}|${media.filePath ?? media.title}|${episode ?? "none"}`;
}

function mediaIdentity(media: NowPlayingMedia): string {
	return `${media.player}|${media.filePath ?? media.title}|${media.windowId}`;
}

let libraryRootCache = { key: "", roots: [] as string[] };

/** Library folders as typed plus their real paths (junction, symlink, subst), resolved once per folder list and off the main thread. */
async function libraryRootsWithRealPaths(folders: Array<{ path: string }>): Promise<string[]> {
	const typed = folders.map((folder) => folder.path).filter((path) => path.trim() !== "");
	const key = typed.join("\n");
	if (key !== libraryRootCache.key) {
		const real = await Promise.all(typed.map((path) => realpath(path).catch(() => path)));
		libraryRootCache = { key, roots: [...new Set([...typed, ...real])] };
	}
	return libraryRootCache.roots;
}

export function getNowPlayingSnapshot(): NowPlayingSnapshot {
	return snapshot;
}

export function subscribeNowPlaying(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function nowPlayingObservable(): ReturnType<typeof observable<NowPlayingSnapshot>> {
	return observable<NowPlayingSnapshot>((emitNext) => {
		emitNext.next(getNowPlayingSnapshot());
		return subscribeNowPlaying((next) => {
			emitNext.next(next);
		});
	});
}

async function reloadMatch(animeId: number): Promise<MatchedAnime | null> {
	if (!db) {
		return null;
	}
	invalidateCandidateCache();
	return matchById(animeId, await loadCandidates(db)) ?? null;
}

async function applyProgress(match: MatchedAnime, episode: number): Promise<MatchedAnime> {
	if (!db) {
		return match;
	}
	const settings = loadAppSettings();
	if (!canApplyProgress(match, episode, settings)) {
		return match;
	}
	await enqueueUpdate(db, {
		animeId: match.id,
		title: match.title,
		episode,
		payload: progressPayload(match, episode),
	});
	if (lastFingerprint) {
		const applied = `${lastFingerprint}|${match.id}|${episode}`;
		appliedFingerprint = applied;
		rememberPlaybackApplied(applied);
	}
	progressRevision += 1;
	return (await reloadMatch(match.id)) ?? withAppliedProgress(match, episode);
}

// no "applied" marking here: a score/status edit must not swallow the playing episode; canApplyProgress skips it once progress covers it
export async function noteManualListUpdate(animeId: number): Promise<void> {
	if (snapshot.match?.id !== animeId) {
		return;
	}
	const match = await reloadMatch(animeId);
	if (!match) {
		return;
	}
	progressRevision += 1;
	emit({ ...snapshot, match, progressRevision });
}

/** Applies an update held for "wait until the player exits"; returns the anime it applied to. */
async function flushPendingExit(settings: ReturnType<typeof loadAppSettings>): Promise<number | null> {
	if (!db || !pendingExit) {
		return null;
	}
	const exit = pendingExit;
	const match = matchById(exit.animeId, await loadCandidates(db));
	if (!match || !canApplyProgress(match, exit.episode, settings)) {
		pendingExit = pendingExit === exit ? null : pendingExit;
		return null;
	}
	const updated = await applyProgress(match, exit.episode);
	// cleared only after the write: a failed one is tried again next tick
	pendingExit = pendingExit === exit ? null : pendingExit;
	if (snapshot.match?.id === match.id) {
		// the next snapshot is idle or the next file: without this one the window would not know which title changed
		emit({ ...snapshot, match: updated, waitingForExit: false, progressRevision });
	}
	return match.id;
}

async function tick(): Promise<void> {
	if (!db || tickInFlight) {
		return;
	}
	tickInFlight = true;
	try {
		await runTick();
	} catch (error) {
		// hana/native failures must not stop the poll loop
		logger.warn("tracker tick failed", error);
	} finally {
		tickInFlight = false;
	}
}

async function runTick(): Promise<void> {
	if (!db) {
		return;
	}
	const settings = loadAppSettings();
	const user = await resolveNowPlayingUser();
	if (!settings.enableRecognition) {
		stopLive();
		delayElapsedSeconds = 0;
		delayLastTickAt = 0;
		sessionStartedAt = 0;
		lastFingerprint = "";
		lastMediaIdentity = "";
		fileEpisode = null;
		pending = null;
		pendingExit = null;
		boundMatch = null;
		if (snapshot.media || snapshot.parsed || snapshot.match) {
			emit(idleSnapshot(user));
			syncDiscordPresence(null, settings);
		}
		return;
	}

	const found = await getNowPlayingMedia(settings, snapshot.media?.windowId);
	// a file outside the library counts as nothing playing (Taiga), so a held update is flushed and the live watch stops
	const media =
		found && libraryAllows(found.filePath, settings.ignoreOutsideLibrary ? await libraryRootsWithRealPaths(settings.libraryFolders) : [], settings.ignoreOutsideLibrary)
			? found
			: null;
	if (!media) {
		stopLive();
		lastMediaIdentity = "";
		await flushPendingExit(settings);
		if (pending) {
			emit({ ...snapshot, media: null, delayRemainingSeconds: 0, playback: null, waitingForExit: false, user });
			syncDiscordPresence(null, settings);
			return;
		}
		delayElapsedSeconds = 0;
		delayLastTickAt = 0;
		sessionStartedAt = 0;
		lastFingerprint = "";
		fileEpisode = null;
		boundMatch = null;
		if (snapshot.media || snapshot.parsed || snapshot.match) {
			emit(idleSnapshot(user));
			syncDiscordPresence(null, settings);
		}
		return;
	}

	const identity = mediaIdentity(media);
	const reuse = !forceRematch && identity === lastMediaIdentity && snapshot.parsed != null && snapshot.media != null;
	forceRematch = false;
	lastMediaIdentity = identity;

	let parsed = snapshot.parsed;
	let match = snapshot.match;
	let similar = snapshot.similar;
	let offList = snapshot.offList;
	if (!reuse) {
		parsed = await parsePlayback(media, {
			ignoredStrings: settings.ignoredStrings,
		});
		if (!parsed) {
			fileEpisode = null;
			emit({
				media,
				parsed: null,
				match: null,
				unrecognized: true,
				offList: null,
				similar: [],
				delayRemainingSeconds: 0,
				playback: null,
				pendingConfirm: pending,
				waitingForExit: false,
				startedAt: snapshot.startedAt,
				progressRevision,
				user,
			});
			syncDiscordPresence(null, settings);
			return;
		}

		fileEpisode = parsed.episode;
		const candidates = await loadCandidates(db);
		const parts = {
			title: parsed.rawTitle,
			season: parsed.season,
			year: parsed.year,
		};
		// Taiga's isValidEpisodeType: an extra (NCOP/NCED/PV/7.5 recap) is not recognised, so no now-playing anime, presence or webhook
		await ensureHanaStore(db);
		const hit = parsed.extra
			? null
			: await hana.match({
					title: parsed.rawTitle,
					season: parsed.season,
					year: parsed.year,
					episode: parsed.episode,
					path: media.filePath ?? undefined,
				});
		const byHand = media.filePath ? findFileMatch(readFileMatches(db), media.filePath) : null;
		const ruled =
			media.filePath && parsed.episode != null ? applyFolderRules(activeFolderRules(db), { path: media.filePath, season: parsed.season, episode: parsed.episode }) : null;
		const stored = media.filePath && parsed.episode == null && !parsed.extra ? storedEpisode(db, media.filePath) : null;
		const routed = byHand ?? ruled ?? stored;
		if (routed) {
			// an off-list target stays unmatched so playback never writes it to the list
			match = matchById(routed.animeId, candidates) ?? null;
			parsed.episode = routed.episode;
		} else {
			match = hit ? matchById(hit.animeId, candidates) : null;
			if (hit) {
				parsed.episode = hit.episode;
			}
		}
		const targetId = routed?.animeId ?? hit?.animeId;
		offList = match || targetId == null ? null : offListTitle(db, targetId);
		similar = match ? [] : await similarParsed(parts, candidates);
	}
	if (!parsed) {
		emit({
			media,
			parsed: null,
			match: null,
			unrecognized: true,
			offList: null,
			similar: [],
			delayRemainingSeconds: 0,
			playback: null,
			pendingConfirm: pending,
			waitingForExit: false,
			startedAt: snapshot.startedAt,
			progressRevision,
			user,
		});
		syncDiscordPresence(null, settings);
		return;
	}

	const key = fingerprint(media, fileEpisode);
	if (key !== lastFingerprint) {
		// a playlist moving to the next file counts as finishing the held one (before lastFingerprint changes, so it is marked under its own key)
		const flushedId = await flushPendingExit(settings);
		if (match && flushedId === match.id) {
			match = (await reloadMatch(match.id)) ?? match;
		}
		lastFingerprint = key;
		if (boundMatch?.identity !== identity) {
			boundMatch = null;
		}
		delayElapsedSeconds = 0;
		delayLastTickAt = Date.now();
		sessionStartedAt = delayLastTickAt;
		pending = null;
		if (match && settings.notifyOnRecognized) {
			const title = t("main.playback.nowPlaying", { title: match.title });
			setAppNotice(title);
			pushNotice({ source: "playback", title: match.title, body: t("main.playback.nowPlayingBody"), target: { action: "openTitle", animeId: match.id } });
		} else if (unrecognizedNotice(match, parsed, settings)) {
			setAppNotice(offList ? t("main.playback.notOnList", { title: offList.title }) : t("main.playback.unrecognized", { title: parsed.title }));
			pushNotice({
				source: "playback",
				title: offList?.title ?? parsed.title,
				body: offList ? t("main.playback.notOnListBody") : t("main.playback.unrecognizedBody"),
				target: { action: "pickTitle" },
			});
		}
	}

	if (!match && boundMatch?.identity === identity) {
		const candidates = await loadCandidates(db);
		match = matchById(boundMatch.animeId, candidates);
		const sourceEpisode = fileEpisode ?? parsed.episode;
		if (match && sourceEpisode != null) {
			const redirected = applyRedirect(match, sourceEpisode, candidates);
			match = redirected.match;
			parsed.episode = redirected.episode;
		}
	}

	const playing = { animeId: match?.id, episode: parsed.episode };
	pending = updateStillFor(pending, playing);
	pendingExit = updateStillFor(pendingExit, playing);

	const hit = await readPlayerProgress(media, settings);
	polledProgress = hit?.progress ?? null;
	ensureLive(hit);
	const progress = currentProgress(media);
	followForSkipping(
		db,
		{ path: media.filePath, animeId: match?.id ?? null, title: match?.title ?? parsed.title, episode: fileEpisode ?? parsed.episode, link: live?.link ?? null, progress },
		settings,
		() => {
			if (live?.progress) {
				stepSkipping(live.progress, loadAppSettings());
			}
			clockStep();
		},
	);
	const now = Date.now();
	advanceClock(now, media, settings, progress);
	const episode = parsed.episode;
	const applyKey = match && episode != null ? `${key}|${match.id}|${episode}` : key;
	if (wasPlaybackApplied(applyKey)) {
		appliedFingerprint = applyKey;
	}
	const { delayRemainingSeconds: remaining, playback } = evaluateRule(settings, progress, appliedFingerprint === applyKey, media.filePath);

	if (match && episode != null && remaining === 0 && appliedFingerprint !== applyKey && !pending) {
		// the file may have been playing for hours: a sync or another device can have moved progress since the match was read
		const held = pendingExit?.animeId === match.id && pendingExit.episode === episode;
		if (!held) {
			match = (await reloadMatch(match.id)) ?? match;
		}
		if (!canApplyProgress(match, episode, settings)) {
			appliedFingerprint = applyKey;
			if (!(match.episodes > 0 && episode > match.episodes)) {
				rememberPlaybackApplied(applyKey);
			}
		} else if (isSkipAhead(match, fileEpisode != null && parsed.episodeLow != null ? episode - (fileEpisode - parsed.episodeLow) : episode)) {
			// skip-ahead asks now, also under waitUntilPlayerExits, so it is never written silently
			pending = {
				animeId: match.id,
				title: match.title,
				episode,
			};
		} else if (settings.waitUntilPlayerExits) {
			pendingExit = {
				animeId: match.id,
				title: match.title,
				episode,
			};
		} else if (settings.askToConfirmUpdate) {
			pending = {
				animeId: match.id,
				title: match.title,
				episode,
			};
		} else {
			// applyProgress marks it applied only once the update is queued, so a failed write is retried next tick
			match = await applyProgress(match, episode);
		}
	}

	const waitingForExit = isWaitingForExit(pendingExit, { animeId: match?.id, episode, applied: appliedFingerprint === applyKey });
	const next: NowPlayingSnapshot = {
		media,
		parsed,
		match,
		unrecognized: !match,
		offList: match ? null : offList,
		similar: match ? [] : similar,
		delayRemainingSeconds: remaining,
		playback,
		pendingConfirm: pending,
		waitingForExit,
		startedAt: sessionStartedAt || now,
		progressRevision,
		user,
	};
	// before the early return below: a saved Discord setting or a pause must reach Discord with the position unchanged (the client skips repeats)
	syncDiscordPresence(next, settings);
	if (
		reuse &&
		snapshot.delayRemainingSeconds === remaining &&
		snapshot.playback?.position === playback?.position &&
		snapshot.playback?.paused === playback?.paused &&
		snapshot.playback?.sections === playback?.sections &&
		snapshot.media?.foreground === media.foreground &&
		snapshot.pendingConfirm === pending &&
		snapshot.waitingForExit === waitingForExit &&
		snapshot.progressRevision === progressRevision
	) {
		return;
	}
	emit(next);
}

export async function confirmPendingUpdate(): Promise<void> {
	const confirmed = pending;
	if (!db || !confirmed) {
		return;
	}
	// taken before any await: a second click (or the tray) finds nothing to confirm
	pending = null;
	const match = (snapshot.match && (await reloadMatch(snapshot.match.id))) || snapshot.match;
	let nextMatch = match;
	if (match && match.id === confirmed.animeId) {
		try {
			nextMatch = await applyProgress(match, confirmed.episode);
		} catch (error) {
			pending = confirmed;
			throw error;
		}
		pushNotice({
			source: "watch-confirm",
			title: t("main.playback.updateTitle", { title: confirmed.title }),
			body: t("main.playback.updatedToEpisode", { episode: confirmed.episode }),
			target: { action: "openTitle", animeId: match.id },
		});
	}
	emit({ ...snapshot, match: nextMatch, pendingConfirm: null, progressRevision });
}

export async function skipPendingUpdate(): Promise<void> {
	const match = snapshot.match;
	const episode = snapshot.parsed?.episode;
	const applied = lastFingerprint && match && episode != null ? `${lastFingerprint}|${match.id}|${episode}` : lastFingerprint;
	appliedFingerprint = applied;
	if (applied) {
		rememberPlaybackApplied(applied);
	}
	pending = null;
	// else a held update would still be written when the player closes
	pendingExit = null;
	emit({ ...snapshot, pendingConfirm: null, waitingForExit: false });
}

async function rememberUserSynonym(animeId: number, rawTitle: string): Promise<void> {
	if (!db) {
		return;
	}
	const title = rawTitle.trim();
	if (!title) {
		return;
	}
	const rows = await db
		.select({
			title: anime.title,
			titles: anime.titles,
			userSynonyms: anime.userSynonyms,
		})
		.from(anime)
		.where(eq(anime.id, animeId))
		.limit(1);
	const row = rows[0];
	if (!row) {
		return;
	}
	const existing = namesFrom(row.title, titleStrings(parseStoredTitles(row.titles)), row.userSynonyms);
	if (existing.some((name) => normalizeTitle(name) === normalizeTitle(title))) {
		return;
	}
	invalidateCandidateCache();
	await db
		.update(anime)
		.set({
			userSynonyms: joinTitleList([...splitTitleList(row.userSynonyms), title]),
		})
		.where(eq(anime.id, animeId));
}

async function flushRematch(): Promise<void> {
	forceRematch = true;
	while (tickInFlight) {
		await new Promise((resolve) => {
			setTimeout(resolve, 20);
		});
	}
	await tick();
}

/** Matches the playing file again when it is still unrecognized, or when it is `changedPath`, whose match the user just changed. */
export async function rematchPlaying(changedPath?: string): Promise<void> {
	const playing = snapshot.media;
	const changed = playing?.filePath != null && changedPath != null && sameFolderPath(playing.filePath, changedPath);
	if (!db || !playing || (snapshot.match && !changed)) {
		return;
	}
	invalidateCandidateCache();
	await flushRematch();
}

export async function chooseNowPlayingMatch(animeId: number): Promise<void> {
	if (!db || !lastMediaIdentity) {
		return;
	}
	const playing = snapshot.media?.filePath;
	if (playing && findFileMatch(readFileMatches(db), playing)) {
		// the file has a hand match, and that would win again: change it instead of teaching the anime this file's name
		await assignFile(db, { path: playing, animeId });
		invalidateCandidateCache();
		await flushRematch();
		return;
	}
	const playingTitle = snapshot.parsed?.title ?? snapshot.parsed?.rawTitle ?? "";
	boundMatch = { identity: lastMediaIdentity, animeId };
	await rememberUserSynonym(animeId, playingTitle);
	const filePath = snapshot.media?.filePath;
	if (filePath) {
		assignAnimeFolderIfEmpty(db, animeId, filePath);
		invalidateCandidateCache();
	}
	await flushRematch();
}

export function initTracker(database: DatabaseClient): void {
	db = database;
	initQueueFlush(database);
	void restartTracker();
	subscribeSettings(() => {
		void restartTracker();
	});
}

let trackerGen = 0;

export async function restartTracker(): Promise<void> {
	// a restart during the async start below must stop that start from creating its timers
	const gen = ++trackerGen;
	if (pollTimer) {
		clearInterval(pollTimer);
		pollTimer = null;
	}
	if (flushTimer) {
		clearInterval(flushTimer);
		flushTimer = null;
	}
	if (clockTimer) {
		clearInterval(clockTimer);
		clockTimer = null;
	}
	if (startTimer) {
		clearTimeout(startTimer);
		startTimer = null;
	}
	if (!db) {
		return;
	}
	const database = db;
	const settings = loadAppSettings();
	const interval = Math.max(1, settings.mediaDetectionInterval) * 1000;
	startTimer = setTimeout(() => {
		startTimer = null;
		void (async () => {
			await refreshRelations(database, activeProvider().relationsColumn);
			if (gen !== trackerGen) {
				return;
			}
			await tick();
			if (gen !== trackerGen) {
				return;
			}
			pollTimer = setInterval(() => {
				void tick();
			}, interval);
			clockTimer = setInterval(clockStep, 1000);
			flushTimer = setInterval(() => {
				void refreshRelations(database, activeProvider().relationsColumn);
			}, 60_000);
		})();
	}, TRACKER_START_DELAY_MS);
}

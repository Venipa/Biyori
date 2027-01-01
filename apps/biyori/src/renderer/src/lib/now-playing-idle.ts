import { episodeInAirWindow, nextListEpisode } from "../../../shared/episode-window";
import { formatAiringDayLabel } from "./format-date";

/** Page size for the continue-watching lists; the UI loads more on demand. */
export const CONTINUE_WATCHING_LIMIT = 20;
export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
export const CONTINUE_STALE_MS = 30 * 24 * 60 * 60 * 1000;

/** "2d 3h", "18h 22m", "4m 05s"; null once the time has passed. */
export function formatCountdown(ms: number): string | null {
	if (ms <= 0) {
		return null;
	}
	const s = Math.floor(ms / 1000);
	const [d, h, m, sec] = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
	if (d > 0) {
		return `${d}d ${h}h`;
	}
	if (h > 0) {
		return `${h}h ${m}m`;
	}
	return `${m}m ${String(sec).padStart(2, "0")}s`;
}

export type IdleHistoryRow = {
	animeId: number;
	episode: number;
	playedAt?: string | null;
};

export type IdleListedRow = {
	id: number;
	title: string;
	status?: string;
	episodes: number;
	episodesWatched: number;
	lastAiredEpisode: number;
	nextAiringAt?: string | null;
	endDate?: string | null;
	lastUpdated?: string | null;
	coverUrl?: string | null;
	type?: string | null;
	libraryEpisodes?: number[];
	episodeSeenAt?: Record<string, string>;
};

export type ContinueWatchingGroups = {
	recent: ContinueWatchingItem[];
	earlier: ContinueWatchingItem[];
	older: ContinueWatchingItem[];
};

export type ContinueWatchingItem = {
	animeId: number;
	title: string;
	nextEpisode: number;
	coverUrl?: string;
	type?: string;
	episodes?: number;
	nextAiringAt?: string;
};

export type UpcomingItem = {
	id: number;
	title: string;
	coverUrl?: string;
	/** first episode air time when AniList knows it */
	startsAt?: string;
	season?: string;
};

export type AiringSoonGroup = {
	label: string;
	items: ContinueWatchingItem[];
};

export function nextUnwatchedEpisode(listed: IdleListedRow): number {
	return listed.lastAiredEpisode + 1;
}

const CONTINUE_STATUSES = new Set(["Currently watching", "Completed", "Plan to watch"]);

function timeMs(value: string | null | undefined): number | null {
	if (!value) {
		return null;
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

function recentAirMs(row: IdleListedRow, now: number): number | null {
	const nextAt = timeMs(row.nextAiringAt);
	const next = nextListEpisode(row.episodesWatched);
	if (nextAt != null && nextAt <= now) {
		return nextAt;
	}
	// ponytail: weekly slots. A show on another cadence is off by that gap until per-episode air times are stored.
	const agoMs = (row.lastAiredEpisode - next) * SEVEN_DAYS_MS;
	if (nextAt != null && nextAt > now && row.lastAiredEpisode >= next) {
		return nextAt - SEVEN_DAYS_MS - agoMs;
	}
	const end = timeMs(row.endDate);
	if (end != null && end <= now && row.lastAiredEpisode >= next) {
		return end - agoMs;
	}
	return null;
}

function isUpcoming(row: IdleListedRow, now: number): boolean {
	const nextAt = timeMs(row.nextAiringAt);
	return nextAt != null && nextAt > now && row.lastAiredEpisode < nextListEpisode(row.episodesWatched);
}

export function buildContinueWatching(
	historyRows: readonly IdleHistoryRow[],
	listed: readonly IdleListedRow[],
	now: number,
	staleMs = CONTINUE_STALE_MS,
	includePlanned = true,
): ContinueWatchingGroups {
	const historyRank = new Map<number, number>();
	const playedAt = new Map<number, number>();
	for (const row of historyRows) {
		if (row.animeId <= 0 || row.episode <= 0 || historyRank.has(row.animeId)) {
			continue;
		}
		historyRank.set(row.animeId, historyRank.size);
		const at = timeMs(row.playedAt);
		if (at != null) {
			playedAt.set(row.animeId, at);
		}
	}
	const ranked: Array<ContinueWatchingItem & { historyRank: number; upcoming: boolean; airMs: number | null; nextAt: number | null; updated: number; stale: boolean }> = [];
	for (const row of listed) {
		if (!row.status || !CONTINUE_STATUSES.has(row.status) || (!includePlanned && row.status === "Plan to watch")) {
			continue;
		}
		const nextEpisode = nextListEpisode(row.episodesWatched);
		const seenAt = timeMs(row.episodeSeenAt?.[String(nextEpisode)]);
		if (!row.libraryEpisodes?.includes(nextEpisode) || seenAt == null || !episodeInAirWindow(row, now)) {
			continue;
		}
		const upcoming = isUpcoming(row, now);
		const airMs = recentAirMs(row, now);
		const lastPlayed = playedAt.get(row.id);
		// the last play decides, not the file's date: a replaced file (a BD upgrade) looks new though the show was left long ago,
		// and a show downloaded long ago looks old though you are in the middle of it
		const newEpisode = upcoming || (airMs != null && now - airMs < staleMs);
		const stale = lastPlayed != null ? now - lastPlayed >= staleMs && !newEpisode : now - seenAt >= staleMs;
		ranked.push({
			animeId: row.id,
			title: row.title,
			nextEpisode,
			coverUrl: row.coverUrl ?? undefined,
			type: row.type ?? undefined,
			episodes: row.episodes,
			historyRank: historyRank.get(row.id) ?? Number.POSITIVE_INFINITY,
			upcoming,
			airMs,
			nextAt: timeMs(row.nextAiringAt),
			updated: lastPlayed ?? 0,
			stale,
		});
	}
	ranked.sort((left, right) => {
		if (left.historyRank !== right.historyRank) {
			return left.historyRank - right.historyRank;
		}
		if (left.upcoming !== right.upcoming) {
			return left.upcoming ? 1 : -1;
		}
		if (left.upcoming) {
			const soon = (left.nextAt ?? Number.POSITIVE_INFINITY) - (right.nextAt ?? Number.POSITIVE_INFINITY);
			if (soon !== 0) {
				return soon;
			}
		} else {
			const aired = (right.airMs ?? -1) - (left.airMs ?? -1);
			if (aired !== 0) {
				return aired;
			}
		}
		return right.updated - left.updated || left.title.localeCompare(right.title);
	});
	const recent: Array<ContinueWatchingItem & { playedAt: number }> = [];
	const earlier: ContinueWatchingItem[] = [];
	const older: ContinueWatchingItem[] = [];
	for (const { historyRank: _historyRank, upcoming: _upcoming, airMs: _airMs, nextAt: _nextAt, updated, stale, ...item } of ranked) {
		const played = updated > 0;
		if (!stale && played) {
			recent.push({ ...item, playedAt: updated });
			continue;
		}
		if (!stale) {
			earlier.push(item);
			continue;
		}
		older.push(item);
	}
	recent.sort((left, right) => right.playedAt - left.playedAt || left.title.localeCompare(right.title));
	return {
		recent: recent.map(({ playedAt: _playedAt, ...item }) => item),
		earlier,
		older,
	};
}

function airingMs(value: string | null | undefined): number | null {
	if (!value) {
		return null;
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? null : time;
}

export function buildAiringSoon(listed: IdleListedRow[], skipAnimeIds: ReadonlySet<number>, now: number): AiringSoonGroup[] {
	const laterEnd = now + SEVEN_DAYS_MS;
	const nowDate = new Date(now);
	const byDay = new Map<string, ContinueWatchingItem[]>();
	for (const row of listed) {
		if (skipAnimeIds.has(row.id)) {
			continue;
		}
		const at = airingMs(row.nextAiringAt);
		if (at == null || at <= now || at > laterEnd) {
			continue;
		}
		const nextEpisode = nextUnwatchedEpisode(row);
		if (row.episodesWatched >= nextEpisode) {
			continue;
		}
		const airingAt = new Date(at);
		const label = formatAiringDayLabel(airingAt, nowDate);
		const items = byDay.get(label) ?? [];
		items.push({
			animeId: row.id,
			title: row.title,
			nextEpisode,
			coverUrl: row.coverUrl ?? undefined,
			type: row.type ?? undefined,
			episodes: row.episodes,
			nextAiringAt: row.nextAiringAt ?? undefined,
		});
		byDay.set(label, items);
	}
	const groups: AiringSoonGroup[] = [];
	for (const [label, items] of byDay) {
		items.sort((a, b) => (airingMs(a.nextAiringAt) ?? 0) - (airingMs(b.nextAiringAt) ?? 0));
		groups.push({ label, items });
	}
	groups.sort((a, b) => (airingMs(a.items[0]?.nextAiringAt) ?? 0) - (airingMs(b.items[0]?.nextAiringAt) ?? 0));
	return groups;
}

export function buildUpcoming(listed: Array<IdleListedRow & { airingStatus: string; season?: string | null }>, skipAnimeIds: ReadonlySet<number>): UpcomingItem[] {
	const items: UpcomingItem[] = [];
	for (const row of listed) {
		if (row.airingStatus !== "Not yet released" || skipAnimeIds.has(row.id)) {
			continue;
		}
		items.push({ id: row.id, title: row.title, coverUrl: row.coverUrl ?? undefined, startsAt: row.nextAiringAt ?? undefined, season: row.season || undefined });
	}
	// dated first (soonest), then the rest by title
	return items.toSorted((a, b) => (timeMs(a.startsAt) ?? Number.POSITIVE_INFINITY) - (timeMs(b.startsAt) ?? Number.POSITIVE_INFINITY) || a.title.localeCompare(b.title));
}

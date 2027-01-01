import { t } from "@biyori/translations/i18n";
import { parseHistoryStamp } from "../lib/history-stamp";

export type StatisticsEntry = {
	title: string;
	status: string;
	episodes: number;
	lastAiredEpisode: number;
	episodesWatched: number;
	timesRewatched: number;
	durationMinutes: number;
	type: string;
	score: number | null;
	airingStatus: string;
	genres: string[];
	libraryEpisodeCount: number;
	/** set for real list rows so charts can show the poster */
	id?: number;
	coverUrl?: string;
};

export type StatBucket = {
	label: string;
	count: number;
	ratio: number;
	total?: number;
	/** the title behind a per-title bucket (rewatches) */
	id?: number;
	coverUrl?: string;
};

export type StatisticsSummary = {
	animeCount: number;
	episodeCount: number;
	spentMinutes: number;
	remainingMinutes: number;
	meanScore: number;
	scoreDeviation: number;
	scoreDistribution: Array<{
		score: number;
		count: number;
		ratio: number;
	}>;
	statusDistribution: StatBucket[];
	typeDistribution: StatBucket[];
	genreDistribution: StatBucket[];
	rewatchDistribution: StatBucket[];
	libraryCoverage: {
		have: number;
		aired: number;
		ratio: number;
		byStatus: StatBucket[];
	};
};

const STATUS_ORDER = ["Currently watching", "Completed", "On hold", "Dropped", "Plan to watch"] as const;
const GENRE_LIMIT = 15;
/** Top rated and Rewatches: rows of posters that scroll sideways. */
const POSTER_LIMIT = 15;

function estimateDuration(entry: StatisticsEntry): number {
	if (entry.durationMinutes > 0) {
		return entry.durationMinutes;
	}
	switch (entry.type) {
		case "Movie":
			return 90;
		case "Special":
			return 12;
		case "Music":
			return 5;
		default:
			return 24;
	}
}

function estimateEpisodeCount(entry: StatisticsEntry): number {
	if (entry.episodes > 0) {
		return entry.episodes;
	}
	const known = Math.max(entry.lastAiredEpisode, entry.episodesWatched);
	if (known < 12) {
		return 12;
	}
	if (known < 24) {
		return 26;
	}
	if (known < 50) {
		return 52;
	}
	return 0;
}

function airedEpisodeCount(entry: StatisticsEntry): number {
	const finished = entry.airingStatus === "Finished airing" || entry.airingStatus === "Cancelled";
	if (finished && entry.episodes > 0) {
		return entry.episodes;
	}
	return Math.max(entry.lastAiredEpisode, entry.episodesWatched, 0);
}

function bucketsFromCounts(counts: Map<string, number>, order?: readonly string[]): StatBucket[] {
	if (counts.size === 0) {
		return [];
	}
	const largest = Math.max(1, ...counts.values());
	const labels: string[] = [];
	if (order) {
		for (const label of order) {
			if (counts.has(label)) {
				labels.push(label);
			}
		}
	}
	const rest = [...counts.keys()].filter((label) => !labels.includes(label)).toSorted((left, right) => left.localeCompare(right));
	for (const label of rest) {
		labels.push(label);
	}
	return labels.map((label) => {
		const count = counts.get(label) ?? 0;
		return { label, count, ratio: count / largest };
	});
}

export function summarizeList(entries: StatisticsEntry[]): StatisticsSummary {
	let episodeCount = 0;
	let spentMinutes = 0;
	let remainingMinutes = 0;
	const scores: number[] = [];
	const scoreCounts = Array.from({ length: 11 }, () => 0);
	const statusCounts = new Map<string, number>();
	const typeCounts = new Map<string, number>();
	const genreCounts = new Map<string, number>();
	const rewatches: Array<{ label: string; count: number; id?: number; coverUrl?: string }> = [];
	let libraryHave = 0;
	let libraryAired = 0;
	const coverageHave = new Map<string, number>();
	const coverageAired = new Map<string, number>();

	for (const entry of entries) {
		// unknown episode count (0): a rewatch is at least what was watched
		const watched = entry.episodesWatched + entry.timesRewatched * (entry.episodes || entry.episodesWatched);
		const duration = estimateDuration(entry);
		episodeCount += watched;
		spentMinutes += duration * watched;
		if (entry.status !== "Completed" && entry.status !== "Dropped") {
			const remaining = Math.max(0, estimateEpisodeCount(entry) - entry.episodesWatched);
			remainingMinutes += duration * remaining;
		}
		if (entry.score != null && entry.score > 0) {
			scores.push(entry.score);
			// 1-9 go in the lowest bar, like they count in the mean
			const index = Math.max(1, Math.min(10, Math.floor(entry.score / 10)));
			scoreCounts[index] += 1;
		}
		statusCounts.set(entry.status, (statusCounts.get(entry.status) ?? 0) + 1);
		const typeLabel = entry.type.trim() || t("common.unknown");
		typeCounts.set(typeLabel, (typeCounts.get(typeLabel) ?? 0) + 1);
		for (const genre of entry.genres) {
			const name = genre.trim();
			if (!name) {
				continue;
			}
			genreCounts.set(name, (genreCounts.get(name) ?? 0) + 1);
		}
		if (entry.timesRewatched > 0) {
			rewatches.push({ label: entry.title, count: entry.timesRewatched, id: entry.id, coverUrl: entry.coverUrl });
		}
		const aired = airedEpisodeCount(entry);
		libraryHave += entry.libraryEpisodeCount;
		libraryAired += aired;
		coverageHave.set(entry.status, (coverageHave.get(entry.status) ?? 0) + entry.libraryEpisodeCount);
		coverageAired.set(entry.status, (coverageAired.get(entry.status) ?? 0) + aired);
	}

	const mean = scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0;
	const deviation = scores.length > 0 ? Math.sqrt(scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length) : 0;
	const largestBucket = Math.max(1, ...scoreCounts);
	const genreBars = bucketsFromCounts(genreCounts)
		.toSorted((left, right) => right.count - left.count || left.label.localeCompare(right.label))
		.slice(0, GENRE_LIMIT);
	const largestGenre = Math.max(1, ...genreBars.map((item) => item.count));
	const rewatchBars = rewatches.toSorted((left, right) => right.count - left.count || left.label.localeCompare(right.label)).slice(0, POSTER_LIMIT);
	const largestRewatch = Math.max(1, ...rewatchBars.map((item) => item.count));
	const coverageBars: StatBucket[] = STATUS_ORDER.filter((status) => coverageAired.has(status) || coverageHave.has(status)).map((status) => {
		const have = coverageHave.get(status) ?? 0;
		const aired = coverageAired.get(status) ?? 0;
		return {
			label: status,
			count: have,
			total: aired,
			ratio: aired > 0 ? Math.min(1, have / aired) : have > 0 ? 1 : 0,
		};
	});

	return {
		animeCount: entries.length,
		episodeCount,
		spentMinutes,
		remainingMinutes,
		meanScore: Number((mean / 10).toFixed(2)),
		scoreDeviation: Number((deviation / 10).toFixed(2)),
		scoreDistribution: Array.from({ length: 10 }, (_, index) => {
			const score = index + 1;
			const value = scoreCounts[score];
			return {
				score,
				count: value,
				ratio: value / largestBucket,
			};
		}),
		statusDistribution: bucketsFromCounts(statusCounts, STATUS_ORDER),
		typeDistribution: bucketsFromCounts(typeCounts),
		genreDistribution: genreBars.map((item) => ({ ...item, ratio: item.count / largestGenre })),
		rewatchDistribution: rewatchBars.map((item) => ({
			label: item.label,
			count: item.count,
			ratio: item.count / largestRewatch,
			id: item.id,
			coverUrl: item.coverUrl,
		})),
		libraryCoverage: {
			have: libraryHave,
			aired: libraryAired,
			ratio: libraryAired > 0 ? Math.min(1, libraryHave / libraryAired) : libraryHave > 0 ? 1 : 0,
			byStatus: coverageBars,
		},
	};
}

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;
export const ACTIVITY_WEEKS = 26;

export type WatchActivity = {
	/** oldest first; `start` is the ISO date the 7-day window begins */
	weeks: Array<{ start: string; count: number; ratio: number }>;
	/** one entry per local calendar day, oldest first, ending today; covers the same span as `weeks` */
	days: Array<{ date: string; count: number; titles: DayTitle[] }>;
	lastSevenDays: { episodes: number; minutes: number };
};

/** What was watched on one day; id is null when the title can't be opened (another service's DB). */
export type DayTitle = { id: number | null; title: string; coverUrl: string; episodes: number };

/** Local calendar day as YYYY-MM-DD (the heatmap is read in the viewer's time zone). */
function localDay(time: number): string {
	const date = new Date(time);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Rolling 7-day windows ending now, so the last column is always "this week". */
export function summarizeActivity(
	rows: ReadonlyArray<{ lastModified: string; episode: number; durationMinutes: number; animeId?: number | null; title?: string; coverUrl?: string }>,
	now = Date.now(),
	weeks = ACTIVITY_WEEKS,
): WatchActivity {
	const counts = Array.from({ length: weeks }, () => 0);
	const dayKeys = Array.from({ length: weeks * 7 }, (_, index) => localDay(now - (weeks * 7 - 1 - index) * DAY_MS));
	const byDay = new Map(dayKeys.map((key) => [key, 0]));
	const titlesByDay = new Map<string, Map<string, DayTitle>>();
	let recentMinutes = 0;
	for (const row of rows) {
		const time = parseHistoryStamp(row.lastModified);
		if (row.episode <= 0 || Number.isNaN(time) || time > now) {
			continue;
		}
		const weeksAgo = Math.floor((now - time) / WEEK_MS);
		if (weeksAgo >= weeks) {
			continue;
		}
		counts[weeks - 1 - weeksAgo] += 1;
		const day = localDay(time);
		const dayCount = byDay.get(day);
		if (dayCount !== undefined) {
			byDay.set(day, dayCount + 1);
			if (row.title) {
				const titles = titlesByDay.get(day) ?? new Map<string, DayTitle>();
				const key = row.animeId == null ? `t:${row.title}` : `i:${row.animeId}`;
				const entry = titles.get(key) ?? { id: row.animeId ?? null, title: row.title, coverUrl: row.coverUrl ?? "", episodes: 0 };
				entry.episodes += 1;
				titles.set(key, entry);
				titlesByDay.set(day, titles);
			}
		}
		if (weeksAgo === 0) {
			recentMinutes += row.durationMinutes;
		}
	}
	const largest = Math.max(1, ...counts);
	return {
		weeks: counts.map((count, index) => ({
			start: new Date(now - (weeks - index) * WEEK_MS).toISOString().slice(0, 10),
			count,
			ratio: count / largest,
		})),
		days: dayKeys.map((date) => ({
			date,
			count: byDay.get(date) ?? 0,
			titles: [...(titlesByDay.get(date)?.values() ?? [])].toSorted((left, right) => right.episodes - left.episodes || left.title.localeCompare(right.title)),
		})),
		lastSevenDays: { episodes: counts[weeks - 1] ?? 0, minutes: recentMinutes },
	};
}

export type TopRatedTitle = { id: number; title: string; score: number; coverUrl: string };

export function topRatedTitles(rows: ReadonlyArray<Omit<TopRatedTitle, "score"> & { score: number | null }>, limit = POSTER_LIMIT): TopRatedTitle[] {
	return rows
		.filter((row): row is TopRatedTitle => row.score != null && row.score > 0)
		.toSorted((left, right) => right.score - left.score || left.title.localeCompare(right.title))
		.slice(0, limit);
}

/**
 * One row per anime across services: services share no id, so rows sharing any folded title are the same anime.
 * The first row of a group stays unless a later one is `better`.
 */
export function mergeByTitle<T>(rows: readonly T[], keys: (row: T) => string[], better: (candidate: T, current: T) => boolean): T[] {
	const groupOf = new Map<string, number>();
	const kept: T[] = [];
	for (const row of rows) {
		const rowKeys = keys(row).filter(Boolean);
		const hit = rowKeys.map((key) => groupOf.get(key)).find((index) => index !== undefined);
		if (hit === undefined) {
			kept.push(row);
		} else if (better(row, kept[hit] as T)) {
			kept[hit] = row;
		}
		const index = hit ?? kept.length - 1;
		for (const key of rowKeys) {
			if (!groupOf.has(key)) {
				groupOf.set(key, index);
			}
		}
	}
	return kept;
}

/** Year recap: list entries finished in a year, plus watch history for the month card when it covers the year. */

import { extname } from "node:path";
import { z } from "zod";
import type { FanInsights } from "./fan-insights";

/** story order: intro first, the summary as the payoff */
export const RECAP_KINDS = ["intro", "bookends", "time", "genres", "topRated", "months", "studios", "taste", "rhythm", "discovery", "themes", "fanTitle", "summary"] as const;
// backdrop picking order: the summary gets the best poster, the intro what is left
const BACKDROP_ORDER = ["summary", "time", "genres", "topRated", "months", "studios", "taste", "rhythm", "discovery", "themes", "bookends", "fanTitle", "intro"] as const;
/** export size by the short side of a story: 1080p = 1080 px (PNG), 4k = 2160 px (saved as WebP) */
export const RECAP_QUALITIES = ["1080p", "4k"] as const;
export type RecapQuality = (typeof RECAP_QUALITIES)[number];
export const RECAP_FORMATS = ["story", "post"] as const;
export type RecapFormat = (typeof RECAP_FORMATS)[number];
export type RecapKind = (typeof RECAP_KINDS)[number];
/** the whole year in one 16:9 image, whatever the format: every card side by side, or as a manga page */
export const RECAP_WIDE_KINDS = ["cards", "manga"] as const;
export const isWideKind = (kind: string) => RECAP_WIDE_KINDS.some((wide) => wide === kind);

export type RecapEntry = {
	id: number;
	title: string;
	coverUrl: string;
	bannerUrl?: string;
	genres: string[];
	studios: string[];
	episodes: number;
	durationMinutes: number;
	score: number | null;
	/** adult (NSFW): counted in every number, never shown as artwork */
	isAdult: boolean;
	/** local calendar date "YYYY-MM-DD" as the service stores it */
	dateCompleted: string;
};

/** coverUrl is "" for adult titles: they stay in the lists, their artwork does not */
export type RecapTitle = { id: number; title: string; coverUrl: string };
export type RecapCount = { label: string; count: number };

export type RecapTotals = { titles: number; episodes: number; minutes: number; meanScore: number | null };

export type Recap = {
	year: number;
	titles: number;
	episodes: number;
	minutes: number;
	meanScore: number | null;
	genres: RecapCount[];
	studios: RecapCount[];
	topRated: Array<RecapTitle & { score: number }>;
	longest: (RecapTitle & { minutes: number }) | null;
	posters: RecapTitle[];
	/** the best rated title that has a banner: stands in on the intro for a user without one */
	banner: { id: number; url: string } | null;
	/** 12 counts: episodes logged per month when history covers the year, else titles finished */
	months: number[];
	monthsFrom: "history" | "list";
	/** cards that have something to show, in order */
	cards: RecapKind[];
	/** blurred poster behind each card: the card's own subject, never the same title twice */
	backdrops: Partial<Record<RecapKind, RecapTitle & { bannerUrl: string }>>;
	/** the year before, for "9 more than 2025"; null when nothing was finished then */
	previous: RecapTotals | null;
	/** first and latest finish that has artwork to show (no adult titles); null with fewer than two */
	bookends: { first: RecapTitle & { date: string }; last: RecapTitle & { date: string } } | null;
	/** what the fan title is built on: the top tag, or the top genre on services without tags */
	theme: { name: string; count: number; from: "tag" | "genre" } | null;
	/** fan insights for the year (no habits: those are all-time) */
	fan: FanInsights | null;
};

const TOP = 5;

function topCounts(values: Iterable<string>): RecapCount[] {
	const counts = new Map<string, number>();
	for (const value of values) {
		counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	return [...counts]
		.map(([label, count]) => ({ label, count }))
		.toSorted((left, right) => right.count - left.count || left.label.localeCompare(right.label))
		.slice(0, TOP);
}

const minutesOf = (entry: RecapEntry) => entry.episodes * entry.durationMinutes;

function totals(entries: readonly RecapEntry[]): RecapTotals {
	const scores = entries.flatMap((entry) => (entry.score !== null && entry.score > 0 ? [entry.score] : []));
	return {
		titles: entries.length,
		episodes: entries.reduce((sum, entry) => sum + entry.episodes, 0),
		minutes: entries.reduce((sum, entry) => sum + minutesOf(entry), 0),
		meanScore: scores.length > 0 ? Math.round((scores.reduce((sum, score) => sum + score, 0) / scores.length) * 10) / 10 : null,
	};
}

/** Finish dates can be just "2026" or "2026-03": AniList allows partial ones. */
const finishedIn = (entry: RecapEntry, year: number) => entry.dateCompleted.slice(0, 4) === String(year);

/** A year's recap opens on 22 December, local midnight; before that it can't be played or exported. */
export function recapUnlocksAt(year: number): number {
	return new Date(year, 11, 22).getTime();
}

/** One card to export; a year that is still locked is refused. */
export const recapCardInput = z
	.object({ year: z.number().int(), kind: z.enum([...RECAP_KINDS, ...RECAP_WIDE_KINDS]), format: z.enum(RECAP_FORMATS), quality: z.enum(RECAP_QUALITIES) })
	.refine((card) => Date.now() >= recapUnlocksAt(card.year), "This recap is still locked");
export type RecapCardInput = z.infer<typeof recapCardInput>;

/** 4K is WebP: as PNG a card is about 4 MB. A name typed as .png or .webp in the save dialog wins. */
export function recapFileType({ quality }: RecapCardInput, path = ""): "png" | "webp" {
	const typed = extname(path).toLowerCase();
	if (typed === ".png" || typed === ".webp") {
		return typed === ".png" ? "png" : "webp";
	}
	return quality === "4k" ? "webp" : "png";
}

export function recapFileName(card: RecapCardInput): string {
	const name = isWideKind(card.kind) ? card.kind : `${card.kind}-${card.format}`;
	return `biyori-recap-${card.year}-${name}${card.quality === "4k" ? "-4k" : ""}.${recapFileType(card)}`;
}

/** Years with at least one finished title, newest first. The running year shows up (locked) from 1 July, later years never. */
export function recapYears(entries: ReadonlyArray<Pick<RecapEntry, "dateCompleted">>, now: number = Date.now()): number[] {
	const years = new Set(entries.map((entry) => Number(entry.dateCompleted.slice(0, 4))).filter((year) => year > 1900 && now >= new Date(year, 6, 1).getTime()));
	return [...years].toSorted((left, right) => right - left);
}

/**
 * history: unix ms of own watch rows; used for the month card only when coversYear (History reaches back to Jan 1).
 * Months are local time: a watch at 00:30 on Jan 1 belongs to the new year.
 */
export function buildRecap(
	entries: readonly RecapEntry[],
	year: number,
	history: { coversYear: boolean; watchedAt: readonly number[] } = { coversYear: false, watchedAt: [] },
	fan: FanInsights | null = null,
): Recap | null {
	const finished = entries.filter((entry) => finishedIn(entry, year));
	if (finished.length === 0) {
		return null;
	}
	const scored = finished.filter((entry): entry is RecapEntry & { score: number } => entry.score !== null && entry.score > 0);
	const byFinish = finished.toSorted((left, right) => right.dateCompleted.localeCompare(left.dateCompleted));
	const longestEntry = finished.reduce((best, entry) => (minutesOf(entry) > minutesOf(best) ? entry : best));

	const months = Array.from({ length: 12 }, () => 0);
	const fromHistory = history.coversYear && history.watchedAt.length > 0;
	if (fromHistory) {
		for (const at of history.watchedAt) {
			const date = new Date(at);
			if (date.getFullYear() === year) {
				months[date.getMonth()] += 1;
			}
		}
	} else {
		for (const entry of finished) {
			const month = Number(entry.dateCompleted.slice(5, 7));
			if (month > 0) {
				months[month - 1] += 1;
			}
		}
	}

	const title = ({ id, title: name, coverUrl, isAdult }: RecapEntry): RecapTitle => ({ id, title: name, coverUrl: isAdult ? "" : coverUrl });
	const before = entries.filter((entry) => finishedIn(entry, year - 1));
	const dated = finished.filter((entry) => !entry.isAdult && entry.dateCompleted.length === 10).toSorted((left, right) => left.dateCompleted.localeCompare(right.dateCompleted));
	const first = dated[0];
	const last = dated.at(-1);
	const topTag = fan?.themes?.tags[0];
	// Kitsu saves genres for few titles: a top genre on under 10% of the year says nothing about it
	const allGenres = topCounts(finished.flatMap((entry) => entry.genres));
	const genres = (allGenres[0]?.count ?? 0) * 10 >= finished.length ? allGenres : [];
	const theme: Recap["theme"] = topTag ? { ...topTag, from: "tag" } : genres[0] ? { name: genres[0].label, count: genres[0].count, from: "genre" } : null;
	const bannerEntry = finished.filter((entry) => !entry.isAdult && entry.bannerUrl).toSorted(byRating)[0];
	const recap: Recap = {
		year,
		...totals(finished),
		genres,
		studios: topCounts(finished.flatMap((entry) => entry.studios)),
		topRated: scored
			.toSorted((left, right) => right.score - left.score || left.title.localeCompare(right.title))
			.slice(0, 4)
			.map((entry) => ({ ...title(entry), score: entry.score })),
		longest: minutesOf(longestEntry) > 0 ? { ...title(longestEntry), minutes: minutesOf(longestEntry) } : null,
		posters: byFinish
			.filter((entry) => !entry.isAdult)
			.slice(0, TOP)
			.map(title),
		banner: bannerEntry?.bannerUrl ? { id: bannerEntry.id, url: bannerEntry.bannerUrl } : null,
		months,
		monthsFrom: fromHistory ? "history" : "list",
		cards: [],
		backdrops: {},
		previous: before.length > 0 ? totals(before) : null,
		bookends: first && last && first !== last ? { first: { ...title(first), date: first.dateCompleted }, last: { ...title(last), date: last.dateCompleted } } : null,
		// a title needs a few shows behind it
		theme: theme && theme.count >= 3 && theme.count * 10 >= finished.length ? theme : null,
		fan,
	};
	recap.cards = RECAP_KINDS.filter((kind) => {
		switch (kind) {
			case "genres":
				return recap.genres.length > 0;
			case "studios":
				return recap.studios.length > 0;
			case "topRated":
				return recap.topRated.length > 0;
			case "months":
				return months.some((count) => count > 0);
			case "time":
				return recap.minutes > 0;
			case "bookends":
				return recap.bookends !== null;
			case "fanTitle":
				return recap.theme !== null;
			case "taste":
			case "rhythm":
			case "discovery":
			case "themes":
				return recap.fan?.[kind] != null;
			default:
				return true;
		}
	});
	recap.backdrops = pickBackdrops(finished, recap, longestEntry);
	return recap;
}

/** Best score first, then the newer finish. */
function byRating(left: RecapEntry, right: RecapEntry): number {
	return (right.score ?? -1) - (left.score ?? -1) || right.dateCompleted.localeCompare(left.dateCompleted);
}

function pickBackdrops(finished: readonly RecapEntry[], recap: Recap, longest: RecapEntry): Recap["backdrops"] {
	// artwork only: adult titles never become a backdrop
	const rated = finished.filter((entry) => !entry.isAdult).toSorted(byRating);
	const busiest = recap.months.indexOf(Math.max(...recap.months)) + 1;
	const genre = recap.genres[0]?.label;
	const studio = recap.studios[0]?.label;
	const subjects: Record<RecapKind, RecapEntry[]> = {
		intro: [],
		summary: rated,
		time: longest.isAdult ? [] : [longest],
		genres: rated.filter((entry) => genre !== undefined && entry.genres.includes(genre)),
		topRated: rated,
		months: rated.filter((entry) => Number(entry.dateCompleted.slice(5, 7)) === busiest),
		studios: rated.filter((entry) => studio !== undefined && entry.studios.includes(studio)),
		// the hot take you loved most, then whatever is left
		taste: rated.filter((entry) => recap.fan?.taste?.love.some((take) => take.id === entry.id)),
		rhythm: [],
		discovery: [],
		themes: [],
		fanTitle: [],
		bookends: rated.filter((entry) => entry.id === recap.bookends?.last.id),
	};
	const used = new Set<number>();
	const backdrops: Recap["backdrops"] = {};
	for (const kind of BACKDROP_ORDER) {
		// the card's subject first, then the next best title nobody else shows
		const pick = [...subjects[kind], ...rated].find((entry) => !used.has(entry.id));
		if (pick) {
			used.add(pick.id);
			backdrops[kind] = { id: pick.id, title: pick.title, coverUrl: pick.coverUrl, bannerUrl: pick.bannerUrl ?? "" };
		}
	}
	return backdrops;
}

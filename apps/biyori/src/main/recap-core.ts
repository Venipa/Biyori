/** Year recap: list entries finished in a year, plus watch history for the month card when it covers the year. */

/** story order: intro first, the summary as the payoff */
export const RECAP_KINDS = ["intro", "time", "genres", "topRated", "months", "studios", "summary"] as const;
// backdrop picking order: the summary gets the best poster, the intro what is left
const BACKDROP_ORDER = ["summary", "time", "genres", "topRated", "months", "studios", "intro"] as const;
export const RECAP_FORMATS = ["story", "post"] as const;
export type RecapFormat = (typeof RECAP_FORMATS)[number];
export type RecapKind = (typeof RECAP_KINDS)[number];

export type RecapEntry = {
	id: number;
	title: string;
	coverUrl: string;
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
	/** 12 counts: episodes logged per month when history covers the year, else titles finished */
	months: number[];
	monthsFrom: "history" | "list";
	/** cards that have something to show, in order */
	cards: RecapKind[];
	/** blurred poster behind each card: the card's own subject, never the same title twice */
	backdrops: Partial<Record<RecapKind, RecapTitle>>;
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

/** Years with at least one finished title, newest first. */
export function recapYears(entries: ReadonlyArray<Pick<RecapEntry, "dateCompleted">>): number[] {
	const years = new Set(entries.map((entry) => Number(entry.dateCompleted.slice(0, 4))).filter((year) => year > 1900));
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
): Recap | null {
	const finished = entries.filter((entry) => entry.dateCompleted.startsWith(`${year}-`));
	if (finished.length === 0) {
		return null;
	}
	const minutesOf = (entry: RecapEntry) => entry.episodes * entry.durationMinutes;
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
			months[Number(entry.dateCompleted.slice(5, 7)) - 1] += 1;
		}
	}

	const title = ({ id, title: name, coverUrl, isAdult }: RecapEntry): RecapTitle => ({ id, title: name, coverUrl: isAdult ? "" : coverUrl });
	const recap: Recap = {
		year,
		titles: finished.length,
		episodes: finished.reduce((sum, entry) => sum + entry.episodes, 0),
		minutes: finished.reduce((sum, entry) => sum + minutesOf(entry), 0),
		meanScore: scored.length > 0 ? Math.round((scored.reduce((sum, entry) => sum + entry.score, 0) / scored.length) * 10) / 10 : null,
		genres: topCounts(finished.flatMap((entry) => entry.genres)),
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
		months,
		monthsFrom: fromHistory ? "history" : "list",
		cards: [],
		backdrops: {},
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
	};
	const used = new Set<number>();
	const backdrops: Recap["backdrops"] = {};
	for (const kind of BACKDROP_ORDER) {
		// the card's subject first, then the next best title nobody else shows
		const pick = [...subjects[kind], ...rated].find((entry) => !used.has(entry.id));
		if (pick) {
			used.add(pick.id);
			backdrops[kind] = { id: pick.id, title: pick.title, coverUrl: pick.coverUrl };
		}
	}
	return backdrops;
}

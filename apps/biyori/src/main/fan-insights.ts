/** "You as a fan": taste, rhythm, discovery, habits and themes from the list and watch history. Pure; shared by Statistics (all time) and the recap (one year). */

export type FanEntry = {
	id: number;
	/** false: the id belongs to another service, so the info page can't open it */
	canOpen?: boolean;
	title: string;
	status: string;
	/** 0-100, null or 0 = unrated */
	score: number | null;
	/** community mean, 0-100; 0 = unknown */
	averageScore: number;
	/** members on the service; 0 = unknown */
	popularity: number;
	genres: string[];
	tags: string[];
	/** airing dates "YYYY", "YYYY-MM" or "YYYY-MM-DD" */
	startDate: string | null;
	endDate: string | null;
	/** local date the user finished it, "YYYY-MM-DD" */
	dateCompleted: string | null;
	timesRewatched: number;
	episodes: number;
	durationMinutes: number;
};

export type FanTitle = { id: number; title: string };
export type FanTake = FanTitle & { canOpen: boolean; you: number; crowd: number };

export type FanInsights = {
	taste: { mean: number; rated: number; love: FanTake[]; hate: FanTake[] } | null;
	rhythm: { hours: number[]; weekdays: number[]; peakHour: number; peakWeekday: number; streakDays: number; biggestDay: { date: string; episodes: number }; total: number } | null;
	discovery: { simulcastShare: number; simulcast: number; dated: number; eras: Array<{ from: number; count: number }>; obscure: (FanTitle & { popularity: number }) | null } | null;
	habits: { backlogTitles: number; backlogHours: number; rewatched: Array<FanTitle & { times: number }>; dropped: Array<{ genre: string; rate: number; count: number }> } | null;
	themes: { tags: Array<{ name: string; count: number }> } | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
// finished within this many days of the finale counts as following it while it aired
const SIMULCAST_DAYS = 45;
const MIN_RATED = 5;
const MIN_WATCHES = 20;
const MIN_GENRE = 10;
const ERA_YEARS = 5;
// tags on nearly every show say nothing about taste
const GENERIC_TAGS = new Set([
	"Male Protagonist",
	"Female Protagonist",
	"Ensemble Cast",
	"Shounen",
	"Seinen",
	"Shoujo",
	"Josei",
	"Kids",
	"Primarily Adult Cast",
	"Primarily Teen Cast",
	"Primarily Female Cast",
	"Primarily Male Cast",
	"Heterosexual",
]);
// unknown lengths in the backlog: a 12-episode season of 24-minute episodes
const GUESS_EPISODES = 12;
const GUESS_MINUTES = 24;

/** "2020", "2020-10" or "2020-10-05" -> local midnight of the last day it can mean; NaN when unreadable */
function endOfDate(value: string | null): number {
	const match = value?.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
	if (!match) {
		return Number.NaN;
	}
	const year = Number(match[1]);
	if (!match[2]) {
		return new Date(year, 11, 31).getTime();
	}
	const month = Number(match[2]) - 1;
	return match[3] ? new Date(year, month, Number(match[3])).getTime() : new Date(year, month + 1, 0).getTime();
}

const localDay = (at: number) => {
	const date = new Date(at);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

function argmax(values: readonly number[]): number {
	return values.reduce((best, value, index) => (value > (values[best] ?? 0) ? index : best), 0);
}

/**
 * year: only titles finished that year and watches of that year (local time); habits are all-time only, so null.
 * watchedAt: unix ms of the user's watched-episode rows.
 */
export function buildFanInsights(entries: readonly FanEntry[], watchedAt: readonly number[], year?: number): FanInsights {
	const finished = entries.filter((entry) => entry.status === "Completed" && (year === undefined || entry.dateCompleted?.slice(0, 4) === String(year)));

	const takes = finished
		.filter((entry) => (entry.score ?? 0) > 0 && entry.averageScore > 0)
		.map((entry) => ({ id: entry.id, title: entry.title, canOpen: entry.canOpen !== false, you: entry.score ?? 0, crowd: entry.averageScore }));
	const byGap = takes.toSorted((left, right) => right.you - right.crowd - (left.you - left.crowd));
	const taste =
		takes.length >= MIN_RATED
			? {
					mean: Math.round((takes.reduce((sum, take) => sum + take.you - take.crowd, 0) / takes.length) * 10) / 10,
					rated: takes.length,
					love: byGap.filter((take) => take.you > take.crowd).slice(0, 3),
					hate: byGap
						.filter((take) => take.you < take.crowd)
						.toReversed()
						.slice(0, 3),
				}
			: null;

	const watches = watchedAt.filter((at) => Number.isFinite(at) && (year === undefined || new Date(at).getFullYear() === year));
	let rhythm: FanInsights["rhythm"] = null;
	if (watches.length >= MIN_WATCHES) {
		const hours = Array.from({ length: 24 }, () => 0);
		const weekdays = Array.from({ length: 7 }, () => 0);
		const days = new Map<string, number>();
		for (const at of watches) {
			const date = new Date(at);
			hours[date.getHours()] += 1;
			weekdays[date.getDay()] += 1;
			const day = localDay(at);
			days.set(day, (days.get(day) ?? 0) + 1);
		}
		const sorted = [...days.keys()].toSorted();
		let streakDays = 0;
		let run = 0;
		let previous = Number.NaN;
		for (const day of sorted) {
			const at = new Date(`${day}T12:00:00`).getTime();
			// noon to noon: a DST change can't make a day look like two
			run = Math.round((at - previous) / DAY_MS) === 1 ? run + 1 : 1;
			streakDays = Math.max(streakDays, run);
			previous = at;
		}
		const [date, episodes] = [...days].reduce((best, day) => (day[1] > best[1] ? day : best));
		rhythm = { hours, weekdays, peakHour: argmax(hours), peakWeekday: argmax(weekdays), streakDays, biggestDay: { date, episodes }, total: watches.length };
	}

	// a finish date of only a year can't tell a simulcast
	const dated = finished.filter((entry) => Number.isFinite(endOfDate(entry.endDate)) && (entry.dateCompleted?.length ?? 0) > 4);
	const simulcast = dated.filter((entry) => {
		const gap = (endOfDate(entry.dateCompleted) - endOfDate(entry.endDate)) / DAY_MS;
		return gap >= -1 && gap <= SIMULCAST_DAYS;
	}).length;
	const eras = new Map<number, number>();
	for (const entry of finished) {
		const start = Number(entry.startDate?.slice(0, 4));
		if (start > 1900) {
			const from = Math.floor(start / ERA_YEARS) * ERA_YEARS;
			eras.set(from, (eras.get(from) ?? 0) + 1);
		}
	}
	const known = finished.filter((entry) => entry.popularity > 0);
	const obscureEntry = known.length > 0 ? known.reduce((best, entry) => (entry.popularity < best.popularity ? entry : best)) : null;
	const discovery =
		finished.length > 0 && (dated.length > 0 || eras.size > 0)
			? {
					simulcastShare: dated.length > 0 ? Math.round((simulcast / dated.length) * 100) : 0,
					simulcast,
					dated: dated.length,
					// empty bins between the oldest and newest stay, so the bars read as a timeline
					eras:
						eras.size > 0
							? Array.from({ length: (Math.max(...eras.keys()) - Math.min(...eras.keys())) / ERA_YEARS + 1 }, (_, index) => {
									const from = Math.min(...eras.keys()) + index * ERA_YEARS;
									return { from, count: eras.get(from) ?? 0 };
								})
							: [],
					obscure: obscureEntry ? { id: obscureEntry.id, title: obscureEntry.title, popularity: obscureEntry.popularity } : null,
				}
			: null;

	let habits: FanInsights["habits"] = null;
	if (year === undefined) {
		const backlog = entries.filter((entry) => entry.status === "Plan to watch");
		const minutes = backlog.reduce(
			(sum, entry) => sum + (entry.episodes > 0 ? entry.episodes : GUESS_EPISODES) * (entry.durationMinutes > 0 ? entry.durationMinutes : GUESS_MINUTES),
			0,
		);
		const totals = new Map<string, number>();
		const drops = new Map<string, number>();
		for (const entry of entries) {
			if (entry.status !== "Completed" && entry.status !== "Dropped") {
				continue;
			}
			for (const genre of entry.genres) {
				totals.set(genre, (totals.get(genre) ?? 0) + 1);
				if (entry.status === "Dropped") {
					drops.set(genre, (drops.get(genre) ?? 0) + 1);
				}
			}
		}
		habits = {
			backlogTitles: backlog.length,
			backlogHours: Math.round(minutes / 60),
			rewatched: entries
				.filter((entry) => entry.timesRewatched > 0)
				.toSorted((left, right) => right.timesRewatched - left.timesRewatched)
				.slice(0, 3)
				.map((entry) => ({ id: entry.id, title: entry.title, times: entry.timesRewatched })),
			dropped: [...totals]
				.filter(([genre, count]) => count >= MIN_GENRE && (drops.get(genre) ?? 0) > 0)
				.map(([genre, count]) => ({ genre, count, rate: Math.round(((drops.get(genre) ?? 0) / count) * 100) }))
				.toSorted((left, right) => right.rate - left.rate || right.count - left.count)
				.slice(0, 3),
		};
	}

	const tagCounts = new Map<string, number>();
	for (const entry of finished) {
		for (const tag of entry.tags) {
			if (!GENERIC_TAGS.has(tag)) {
				tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
			}
		}
	}
	const tags = [...tagCounts]
		.map(([name, count]) => ({ name, count }))
		.toSorted((left, right) => right.count - left.count || left.name.localeCompare(right.name))
		.slice(0, 8);

	return { taste, rhythm, discovery, habits, themes: tags.length >= 3 ? { tags } : null };
}

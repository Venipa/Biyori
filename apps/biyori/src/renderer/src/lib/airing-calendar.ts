import { addDays, addMonths, format, isSameMonth, startOfDay, startOfMonth } from "date-fns";
import type { AiringEpisode } from "@/lib/schemas/airing-episode";
import type { FirstDayOfWeek } from "@/lib/schemas/app-settings";

/** What the calendar needs of a listed title (`anime.listed`). */
export type CalendarShow = {
	id: number;
	title: string;
	status: string;
	episodes: number;
	episodesWatched: number;
	lastAiredEpisode: number;
	nextAiringAt?: string | null;
	coverUrl?: string | null;
	type?: string | null;
	libraryEpisodes?: readonly number[];
};

export type EpisodeState = "library" | "missing" | "upcoming" | "watched";
export type CalendarFilter = "all" | "watching" | "planned";
/** `last` is above `episode` when several episodes came out at the same time. */
export type CalendarEpisode = { show: CalendarShow; episode: number; last: number; airsAt: Date; state: EpisodeState; mark: "premiere" | "finale" | null };

/** "5" or "1–7" */
export const episodeRange = ({ episode, last }: Pick<CalendarEpisode, "episode" | "last">): string => (last > episode ? `${episode}–${last}` : String(episode));

export function weekStart(date: Date, firstDay: FirstDayOfWeek): Date {
	const day = startOfDay(date);
	return addDays(day, -((day.getDay() - (firstDay === "sunday" ? 0 : 1) + 7) % 7));
}

export const daysFrom = (start: Date, count: number): Date[] => Array.from({ length: count }, (_, index) => addDays(start, index));

/** Whole weeks that cover the month of `date`. */
export function monthDays(date: Date, firstDay: FirstDayOfWeek): Date[] {
	const first = startOfMonth(date);
	const start = weekStart(first, firstDay);
	const days: Date[] = [];
	for (let day = start; days.length % 7 !== 0 || days.length === 0 || isSameMonth(day, first); day = addDays(start, days.length)) {
		days.push(day);
	}
	return days;
}

export function shiftPeriod(date: Date, view: "week" | "month", step: number): Date {
	return view === "week" ? addDays(date, 7 * step) : addMonths(startOfMonth(date), step);
}

export const dayKey = (date: Date): string => format(date, "yyyy-MM-dd");

const BLOCK_MS = 28 * 24 * 60 * 60 * 1000;

/** The fixed four-week blocks that cover a range. The same moment is always in the same block, so each is loaded once. */
export function airingBlocks(from: Date, to: Date): { from: Date; to: Date }[] {
	const blocks: { from: Date; to: Date }[] = [];
	for (let start = Math.floor(from.getTime() / BLOCK_MS) * BLOCK_MS; start < to.getTime(); start += BLOCK_MS) {
		blocks.push({ from: new Date(start), to: new Date(start + BLOCK_MS) });
	}
	return blocks;
}

/** The next episode of each title, from the list itself: shown until the exact schedule is here, or when it cannot be loaded. */
export function nextEpisodes(shows: readonly CalendarShow[]): AiringEpisode[] {
	return shows.flatMap((show) => (show.nextAiringAt ? [{ animeId: show.id, episode: show.lastAiredEpisode + 1, airsAt: show.nextAiringAt }] : []));
}

function episodeState(show: CalendarShow, episode: number, airsAt: Date, now: number): EpisodeState {
	if (show.status === "Completed" || episode <= show.episodesWatched) {
		return "watched";
	}
	if (show.libraryEpisodes?.includes(episode)) {
		return "library";
	}
	return airsAt.getTime() > now ? "upcoming" : "missing";
}

function matches(status: string, filter: CalendarFilter): boolean {
	switch (filter) {
		case "watching":
			// finished shows were watched, so a past week keeps them
			return status === "Currently watching" || status === "Completed";
		case "planned":
			return status === "Plan to watch";
		default:
			return status !== "Dropped";
	}
}

/** Episodes of one show released together become one entry, unless only some of them are watched or on disk. */
function joinReleases(sorted: readonly CalendarEpisode[]): CalendarEpisode[] {
	const joined: CalendarEpisode[] = [];
	for (const item of sorted) {
		const previous = joined.at(-1);
		if (previous?.show.id === item.show.id && previous.airsAt.getTime() === item.airsAt.getTime() && previous.state === item.state && previous.last + 1 === item.episode) {
			previous.last = item.episode;
			continue;
		}
		joined.push({ ...item });
	}
	return joined.map((item) => ({ ...item, mark: item.episode === 1 ? "premiere" : item.last === item.show.episodes ? "finale" : null }));
}

/** Episodes by local day, in air order. */
export function episodesByDay(airing: readonly AiringEpisode[], shows: readonly CalendarShow[], now: number, filter: CalendarFilter = "all"): Map<string, CalendarEpisode[]> {
	const byId = new Map(shows.map((show) => [show.id, show]));
	const days = new Map<string, CalendarEpisode[]>();
	for (const { animeId, episode, airsAt } of airing) {
		const show = byId.get(animeId);
		const at = new Date(airsAt);
		if (!show || Number.isNaN(at.getTime()) || !matches(show.status, filter)) {
			continue;
		}
		const key = dayKey(at);
		const list = days.get(key) ?? [];
		list.push({ show, episode, last: episode, airsAt: at, state: episodeState(show, episode, at, now), mark: null });
		days.set(key, list);
	}
	for (const [key, list] of days) {
		list.sort((a, b) => a.airsAt.getTime() - b.airsAt.getTime() || a.show.title.localeCompare(b.show.title) || a.show.id - b.show.id || a.episode - b.episode);
		days.set(key, joinReleases(list));
	}
	return days;
}

/** The day of the week (1-7, in display order) in the tall column of `plannerCells`: the middle one, so each row holds three days in a row. */
const TALL_DAY = 4;

/**
 * For windows too narrow for seven columns: two rows of three days and one tall day on the right.
 * With weeks starting on Monday: Monday to Wednesday, Friday to Sunday below, and Thursday on the right.
 */
export function plannerCells(): { gridColumn: number; gridRow: string }[] {
	return Array.from({ length: 7 }, (_, index) => {
		const day = index + 1;
		if (day === TALL_DAY) {
			return { gridColumn: 4, gridRow: "1 / span 2" };
		}
		const place = day < TALL_DAY ? index : index - 1;
		return { gridColumn: (place % 3) + 1, gridRow: String(Math.floor(place / 3) + 1) };
	});
}

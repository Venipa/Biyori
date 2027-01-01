import { and, eq, ne } from "drizzle-orm";
import type { AiringEpisode } from "../../lib/schemas/airing-episode";
import type { DatabaseClient } from "../db";
import { anime, listEntry } from "../db/schema";
import { anilistGraphql } from "./client";
import { savedFor, savedKey } from "./saved-responses";

const HOUR = 60 * 60 * 1000;
/** Pages in one request: 300 episodes, more than a month of a large list. */
const PAGES = [1, 2, 3, 4, 5, 6] as const;

export const AIRING_SCHEDULE = `query($ids: [Int], $from: Int, $to: Int) {
${PAGES.map(
	(page) => `  p${page}: Page(page: ${page}, perPage: 50) {
    airingSchedules(mediaId_in: $ids, airingAt_greater: $from, airingAt_lesser: $to, sort: TIME) { mediaId episode airingAt }
  }`,
).join("\n")}
}`;

type RawSchedule = Record<`p${(typeof PAGES)[number]}`, { airingSchedules?: ({ mediaId: number; episode: number; airingAt: number } | null)[] | null } | null>;

export function toAiringEpisodes(data: RawSchedule): AiringEpisode[] {
	return PAGES.flatMap((page) => data[`p${page}`]?.airingSchedules ?? []).flatMap((row) =>
		row ? [{ animeId: row.mediaId, episode: row.episode, airsAt: new Date(row.airingAt * 1000).toISOString() }] : [],
	);
}

type ShowDates = { airingStatus: string; startDate: string | null; endDate: string | null };

/** False only when its dates rule it out, so a year-long list asks about the shows of that time alone. Dates can be partial ("2026-12"). */
export function canAirBetween(show: ShowDates, from: Date, to: Date): boolean {
	// a day of room on both sides: these are dates in Japan
	const first = new Date(from.getTime() - 24 * HOUR).toISOString();
	const last = new Date(to.getTime() + 24 * HOUR).toISOString();
	if (show.startDate && show.startDate > last.slice(0, show.startDate.length)) {
		return false;
	}
	if (show.endDate) {
		return show.endDate >= first.slice(0, show.endDate.length);
	}
	return show.airingStatus !== "Finished airing";
}

/** Exact air times of the episodes of listed titles between two moments; dropped titles are left out. */
export async function loadAiringSchedule(
	db: DatabaseClient,
	range: { from: Date; to: Date },
	auth: { userId: number; token: string } | null,
	signal?: AbortSignal,
): Promise<AiringEpisode[]> {
	const ids = db
		.select({ id: anime.id, airingStatus: anime.airingStatus, startDate: anime.startDate, endDate: anime.endDate })
		.from(anime)
		.innerJoin(listEntry, and(eq(listEntry.animeId, anime.id), ne(listEntry.status, "Dropped")))
		.all()
		.filter((row) => canAirBetween(row, range.from, range.to))
		.map((row) => row.id)
		.toSorted((a, b) => a - b);
	if (ids.length === 0) {
		return [];
	}
	const variables = { ids, from: Math.floor(range.from.getTime() / 1000) - 1, to: Math.floor(range.to.getTime() / 1000) };
	const data = await savedFor(HOUR, db, savedKey(auth?.userId ?? 0, AIRING_SCHEDULE, variables), () =>
		anilistGraphql<RawSchedule>({ query: AIRING_SCHEDULE, variables, token: auth?.token, signal, refusable: true }),
	);
	return toAiringEpisodes(data);
}

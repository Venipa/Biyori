import { and, eq, gte, isNotNull, lt, min, ne, or } from "drizzle-orm";
import { parseHistoryStamp } from "../lib/history-stamp";
import { parseJsonArray } from "../lib/parse-json-array";
import { displayTitleFromRow } from "./anilist/map";
import type { DatabaseClient } from "./db";
import { anime, history, listEntry } from "./db/schema";
import { buildRecap, type Recap, type RecapEntry, recapYears } from "./recap-core";
import { loadAppSettings } from "./settings";

export type RecapResult = {
	years: number[];
	recap: Recap | null;
	/** unix ms of the oldest own watch row; null without any */
	historyStart: number | null;
};

const names = (json: string) => parseJsonArray(json).flatMap((value) => (typeof value === "string" && value ? [value] : []));

/** The active account's recap for a year (default: the newest year with finished titles). */
export function loadRecap(db: DatabaseClient, account: string, year?: number): RecapResult {
	const titleLanguage = loadAppSettings().titleLanguage;
	const entries: RecapEntry[] = db
		.select({
			id: anime.id,
			title: anime.title,
			titles: anime.titles,
			coverUrl: anime.coverUrl,
			genres: anime.genres,
			studios: anime.producers,
			episodes: anime.episodes,
			episodesWatched: listEntry.episodesWatched,
			durationMinutes: anime.durationMinutes,
			score: listEntry.score,
			isAdult: anime.isAdult,
			dateCompleted: listEntry.dateCompleted,
		})
		.from(listEntry)
		.innerJoin(anime, eq(listEntry.animeId, anime.id))
		.where(and(eq(listEntry.status, "Completed"), isNotNull(listEntry.dateCompleted), ne(listEntry.dateCompleted, "")))
		.all()
		.map((row) => ({
			id: row.id,
			title: displayTitleFromRow(row.title, row.titles, titleLanguage),
			coverUrl: row.coverUrl,
			genres: names(row.genres),
			studios: names(row.studios),
			// unknown episode counts (still airing when finished) fall back to what was watched
			episodes: row.episodes > 0 ? row.episodes : row.episodesWatched,
			durationMinutes: row.durationMinutes,
			score: row.score,
			isAdult: row.isAdult === 1,
			dateCompleted: row.dateCompleted ?? "",
		}));
	const years = recapYears(entries);
	const chosen = year ?? years[0];
	const own = and(eq(history.kind, "history"), or(eq(history.account, account), eq(history.account, "")));
	const oldest = db
		.select({ at: min(history.lastModified) })
		.from(history)
		.where(own)
		.get()?.at;
	const historyStart = oldest ? parseHistoryStamp(oldest) : null;
	if (chosen === undefined) {
		return { years, recap: null, historyStart };
	}
	// stamps are UTC text: a day of margin each side, the local year is cut in buildRecap
	const watchedAt = db
		.select({ at: history.lastModified })
		.from(history)
		.where(and(own, gte(history.lastModified, `${chosen - 1}-12-31`), lt(history.lastModified, `${chosen + 1}-01-02`)))
		.all()
		.map((row) => parseHistoryStamp(row.at))
		.filter(Number.isFinite);
	const coversYear = historyStart !== null && historyStart <= new Date(chosen, 0, 1).getTime();
	return { years, recap: buildRecap(entries, chosen, { coversYear, watchedAt }), historyStart };
}

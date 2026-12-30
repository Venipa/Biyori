import { eq, isNull } from "drizzle-orm";
import { parseStoredTitles, titleStrings, titlesFromFallback } from "../../lib/anime-titles";
import { isInMoviesFolder } from "../../lib/library-kind";
import { parseJsonArray } from "../../lib/parse-json-array";
import { parseRelatedMedia } from "../../lib/schemas/related-media";
import type { DatabaseClient } from "../db";
import { anime, listEntry } from "../db/schema";
import { loadAppSettings } from "../settings";
import { hana } from "./hana-client";
import { type Candidate, namesFrom } from "./match-core";
import { relationRules, toHanaRelations } from "./relations";
import { tvPrequelSeasonIndex, tvRowsById } from "./series-season";

export type { Candidate } from "./match-core";
export { matchById, namesFrom, similarParsed, suggestTitles } from "./match-core";

export function toHanaCandidates(candidates: Candidate[]) {
	return candidates.map((candidate) => ({
		id: candidate.id,
		names: candidate.names,
		episodes: candidate.episodes,
		folder: candidate.folder ?? "",
		seriesSeason: candidate.seriesSeason ?? undefined,
	}));
}

const CANDIDATE_TTL_MS = 15_000;
let candidateCache: { at: number; rows: Candidate[] } | null = null;

export function invalidateCandidateCache(): void {
	candidateCache = null;
}

export async function loadCandidates(db: DatabaseClient): Promise<Candidate[]> {
	if (candidateCache && Date.now() - candidateCache.at < CANDIDATE_TTL_MS) {
		return candidateCache.rows;
	}
	const rows = await db
		.select({
			id: anime.id,
			title: anime.title,
			titles: anime.titles,
			userSynonyms: anime.userSynonyms,
			type: anime.type,
			coverUrl: anime.coverUrl,
			bannerUrl: anime.bannerUrl,
			episodes: anime.episodes,
			folder: anime.folder,
			fansub: anime.fansub,
			lastAiredEpisode: anime.lastAiredEpisode,
			airingStatus: anime.airingStatus,
			season: anime.season,
			averageScore: anime.averageScore,
			synopsis: anime.synopsis,
			genres: anime.genres,
			producers: anime.producers,
			episodesWatched: listEntry.episodesWatched,
			status: listEntry.status,
			rewatching: listEntry.rewatching,
			score: listEntry.score,
			notes: listEntry.notes,
			timesRewatched: listEntry.timesRewatched,
			dateStarted: listEntry.dateStarted,
			dateCompleted: listEntry.dateCompleted,
			private: listEntry.private,
			related: anime.related,
		})
		.from(listEntry)
		.innerJoin(anime, eq(listEntry.animeId, anime.id));

	const listed = rows.map((row) => ({ id: row.id, type: row.type, related: parseRelatedMedia(row.related) }));
	const tvById = tvRowsById(listed);
	const mapped = rows.map((row) => ({
		id: row.id,
		title: row.title,
		titles: parseStoredTitles(row.titles) ?? titlesFromFallback(row.title),
		userSynonyms: row.userSynonyms,
		type: row.type,
		coverUrl: row.coverUrl,
		bannerUrl: row.bannerUrl,
		episodes: row.episodes,
		episodesWatched: row.episodesWatched,
		status: row.status,
		rewatching: row.rewatching === 1,
		folder: row.folder,
		fansub: row.fansub,
		lastAiredEpisode: row.lastAiredEpisode,
		airingStatus: row.airingStatus,
		season: row.season,
		averageScore: row.averageScore,
		synopsis: row.synopsis,
		genres: parseJsonArray(row.genres),
		producers: parseJsonArray(row.producers),
		score: row.score,
		notes: row.notes,
		timesRewatched: row.timesRewatched,
		dateStarted: row.dateStarted,
		dateCompleted: row.dateCompleted,
		private: row.private === 1,
		names: namesFrom(row.title, titleStrings(parseStoredTitles(row.titles) ?? titlesFromFallback(row.title)), row.userSynonyms),
		seriesSeason: tvPrequelSeasonIndex(row.id, listed, tvById),
	}));
	candidateCache = { at: Date.now(), rows: mapped };
	return mapped;
}

/**
 * Library scans also see off-list anime that own a folder or are a relation target of a listed one,
 * so linked NAS folders and split cours index correctly. The tracker uses `loadCandidates` only, so playback never writes these to the list.
 */
async function loadLibraryHanaCandidates(db: DatabaseClient, listed: Candidate[]): Promise<ReturnType<typeof toHanaCandidates>> {
	const folders = loadAppSettings().libraryFolders;
	// hana matches the files of a claimed folder only to the anime that claims it; in a Movies folder that would swallow the other titles
	const claimed = (folder: string) => (folder && isInMoviesFolder(folder, folders) ? "" : folder);
	const listedIds = new Set(listed.map((candidate) => candidate.id));
	const targets = new Set(
		relationRules()
			.filter((rule) => listedIds.has(rule.fromId))
			.map((rule) => rule.toId),
	);
	const offList = await db
		.select({ id: anime.id, title: anime.title, titles: anime.titles, userSynonyms: anime.userSynonyms, episodes: anime.episodes, folder: anime.folder })
		.from(anime)
		.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
		.where(isNull(listEntry.animeId));
	const extra = offList
		.filter((row) => claimed(row.folder) !== "" || targets.has(row.id))
		.map((row) => ({
			id: row.id,
			names: namesFrom(row.title, titleStrings(parseStoredTitles(row.titles) ?? titlesFromFallback(row.title)), row.userSynonyms),
			episodes: row.episodes,
			folder: claimed(row.folder),
			seriesSeason: undefined,
		}));
	return [...toHanaCandidates(listed.map((candidate) => ({ ...candidate, folder: claimed(candidate.folder ?? "") }))), ...extra];
}

let pushed: { rows: Candidate[]; rules: ReturnType<typeof relationRules>; key: string } | null = null;
let pushing: Promise<unknown> = Promise.resolve();

/**
 * Makes hana's process-wide store match the current candidates and relations; await it before any hana match/recognize/scan/findEpisode.
 * Rebuilt rows (15 s TTL, invalidateCandidateCache after every scan, a provider switch) are compared by content,
 * so hana only re-indexes (40-95 ms) when something it sees actually changed.
 */
export function ensureHanaStore(db: DatabaseClient): Promise<void> {
	const run = pushing.then(async () => {
		const rows = await loadCandidates(db);
		const rules = relationRules();
		if (pushed?.rows === rows && pushed.rules === rules) {
			return;
		}
		const input = { candidates: await loadLibraryHanaCandidates(db, rows), relations: toHanaRelations() };
		const key = JSON.stringify(input);
		if (key !== pushed?.key) {
			await hana.setCandidates(input);
		}
		pushed = { rows, rules, key };
	});
	pushing = run.catch(() => undefined);
	return run;
}

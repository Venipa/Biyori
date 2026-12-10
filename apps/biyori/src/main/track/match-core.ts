import type { TitleParts } from "@biyori/recognition";
import type { StoredAnimeTitles } from "../../lib/anime-titles";
import { splitTitleList } from "../../lib/split-title-list";
import { hana } from "./hana-client";
import type { MatchedAnime, SimilarTitle } from "./types";

export type Candidate = {
	id: number;
	title: string;
	titles: StoredAnimeTitles;
	userSynonyms: string;
	type: string;
	coverUrl: string;
	bannerUrl: string;
	episodes: number;
	episodesWatched: number;
	status: string;
	rewatching: boolean;
	private: boolean;
	folder: string;
	fansub: string;
	lastAiredEpisode: number;
	airingStatus: string;
	season: string;
	averageScore: number;
	synopsis: string;
	genres: string[];
	producers: string[];
	score: number | null;
	notes: string;
	timesRewatched: number;
	dateStarted: string | null;
	dateCompleted: string | null;
	names: string[];
	seriesSeason?: number | null;
};

export function namesFrom(title: string, extraTitles: readonly string[] = [], userSynonyms = ""): string[] {
	const names: string[] = [];
	const seen = new Set<string>();
	for (const item of [title, ...extraTitles, ...splitTitleList(userSynonyms)]) {
		// raw: hana normalizes and dedupes on its side
		if (!item || seen.has(item)) {
			continue;
		}
		seen.add(item);
		names.push(item);
	}
	return names;
}

function toMatch(candidate: Candidate): MatchedAnime {
	return {
		id: candidate.id,
		title: candidate.title,
		titles: candidate.titles,
		type: candidate.type,
		coverUrl: candidate.coverUrl,
		bannerUrl: candidate.bannerUrl,
		episodes: candidate.episodes,
		episodesWatched: candidate.episodesWatched,
		status: candidate.status,
		rewatching: candidate.rewatching,
		private: candidate.private,
		folder: candidate.folder,
		fansub: candidate.fansub,
		lastAiredEpisode: candidate.lastAiredEpisode,
		airingStatus: candidate.airingStatus,
		season: candidate.season,
		averageScore: candidate.averageScore,
		synopsis: candidate.synopsis,
		genres: candidate.genres,
		producers: candidate.producers,
		score: candidate.score,
		notes: candidate.notes,
		timesRewatched: candidate.timesRewatched,
		dateStarted: candidate.dateStarted,
		dateCompleted: candidate.dateCompleted,
	};
}

export function matchById(id: number, candidates: Candidate[]): MatchedAnime | null {
	const hit = candidates.find((item) => item.id === id);
	return hit ? toMatch(hit) : null;
}

/** Hits come from hana's store (await ensureHanaStore first), limited to `candidates`. */
export async function similarParsed(parsed: TitleParts, candidates: Candidate[]): Promise<SimilarTitle[]> {
	const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
	const hits = await hana.rank({ title: parsed.title, season: parsed.season, year: parsed.year, ids: [...byId.keys()] });
	return hits.flatMap((hit) => {
		const candidate = byId.get(hit.id);
		return candidate ? [{ id: candidate.id, title: candidate.title, coverUrl: candidate.coverUrl, type: candidate.type, score: hit.score }] : [];
	});
}

export type TitleSuggestion = {
	id: number;
	title: string;
	type: string;
	coverUrl: string;
	status: string;
	episodesWatched: number;
	episodes: number;
	score: number;
};

/** Hits come from hana's store (await ensureHanaStore first), limited to `candidates`. */
export async function suggestTitles(query: string, candidates: Candidate[]): Promise<TitleSuggestion[]> {
	const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
	const hits = await hana.search({ query, ids: [...byId.keys()] });
	return hits.flatMap((hit) => {
		const candidate = byId.get(hit.id);
		return candidate
			? [
					{
						id: candidate.id,
						title: candidate.title,
						type: candidate.type,
						coverUrl: candidate.coverUrl,
						status: candidate.status,
						episodesWatched: candidate.episodesWatched,
						episodes: candidate.episodes,
						score: hit.score,
					},
				]
			: [];
	});
}

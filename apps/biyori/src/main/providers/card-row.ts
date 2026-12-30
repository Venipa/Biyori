import { estimateLastAired } from "../../lib/aired-estimate";
import { stringifyMediaTitles } from "../../lib/anime-titles";
import type { AnilistMediaCardCached } from "../../lib/schemas/anilist-media-card";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import { pickTitle } from "../anilist/map";
import type { AnimeInsert } from "../db/types";

/** The stored anime row from a service's discover card, so Kitsu and MAL map each field once; `extra` holds what cards do not carry. */
export function rowFromCard(
	card: AnilistMediaCardCached,
	titleLanguage: TitleLanguage,
	extra: { synonyms: string[]; durationMinutes: number; nextAiringAt: string | null; broadcast: string | null; now: number },
): AnimeInsert & { id: number } {
	return {
		id: card.id,
		title: pickTitle(card.titles, titleLanguage),
		titles: stringifyMediaTitles(card.titles, extra.synonyms),
		type: card.format,
		episodes: card.episodes,
		durationMinutes: extra.durationMinutes,
		averageScore: card.averageScore,
		popularity: card.popularity,
		isAdult: card.isAdult ? 1 : 0,
		ratedRank: card.ratedRank,
		popularRank: card.popularRank,
		season: card.season && card.seasonYear != null ? `${card.season.charAt(0)}${card.season.slice(1).toLowerCase()} ${card.seasonYear}` : "",
		airingStatus: card.status,
		genres: JSON.stringify(card.genres),
		tags: JSON.stringify(card.tags),
		producers: JSON.stringify(card.producers),
		synopsis: card.synopsis,
		nextAiringAt: extra.nextAiringAt,
		lastAiredEpisode: estimateLastAired({
			airingStatus: card.status,
			episodes: card.episodes,
			startDate: card.startDate,
			endDate: card.endDate,
			nextAiringAt: extra.nextAiringAt,
			now: extra.now,
		}),
		broadcast: extra.broadcast,
		startDate: card.startDate,
		endDate: card.endDate,
		coverUrl: card.coverUrl,
		bannerUrl: card.bannerUrl,
		malId: card.malId,
		anilistId: card.anilistId ?? null,
	};
}

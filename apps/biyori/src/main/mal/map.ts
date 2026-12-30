import { z } from "zod";
import { nextBroadcastAt } from "../../lib/aired-estimate";
import { stringifyMediaTitles } from "../../lib/anime-titles";
import type { AnilistMediaCardCached } from "../../lib/schemas/anilist-media-card";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import type { RelatedMedia } from "../../lib/schemas/related-media";
import type { ListStatus } from "../../shared/list";
import { isAdultMedia, pickTitle } from "../anilist/map";
import type { AnimeInsert, ListEntryInsert } from "../db/types";
import { rowFromCard } from "../providers/card-row";
import type { BookResult, EntryChanges } from "../providers/types";

export const malListStatusSchema = z.object({
	status: z.enum(["watching", "completed", "on_hold", "dropped", "plan_to_watch"]).nullable().optional(),
	score: z.number().nullable().optional(),
	num_episodes_watched: z.number().nullable().optional(),
	is_rewatching: z.boolean().nullable().optional(),
	start_date: z.string().nullable().optional(),
	finish_date: z.string().nullable().optional(),
	num_times_rewatched: z.number().nullable().optional(),
	comments: z.string().nullable().optional(),
	updated_at: z.string().nullable().optional(),
});

export type MalListStatus = z.infer<typeof malListStatusSchema>;

export const malListPageSchema = z.object({
	data: z.array(z.object({ node: z.lazy(() => malAnimeNodeSchema), list_status: malListStatusSchema })),
	paging: z.object({ next: z.string().optional() }).optional(),
});

export const malUserSchema = z.object({
	id: z.number(),
	name: z.string(),
	picture: z.string().optional(),
});

export function mapMalStatus(status: MalListStatus["status"]): ListStatus {
	switch (status) {
		case "completed":
			return "Completed";
		case "on_hold":
			return "On hold";
		case "dropped":
			return "Dropped";
		case "plan_to_watch":
			return "Plan to watch";
		default:
			return "Currently watching";
	}
}

export function toMalStatus(status: ListStatus): NonNullable<MalListStatus["status"]> {
	switch (status) {
		case "Completed":
			return "completed";
		case "On hold":
			return "on_hold";
		case "Dropped":
			return "dropped";
		case "Plan to watch":
			return "plan_to_watch";
		default:
			return "watching";
	}
}

/** PATCH my_list_status form; MAL keeps what is left out. changes.score is 0-100, MAL takes 0-10. */
export function malPatchForm(changes: EntryChanges): Record<string, string> {
	return {
		...(changes.status !== undefined ? { status: toMalStatus(changes.status) } : {}),
		...(changes.rewatching !== undefined ? { is_rewatching: String(changes.rewatching) } : {}),
		...(changes.progress !== undefined ? { num_watched_episodes: String(changes.progress) } : {}),
		// 1-4 must not round to 0, which clears the score on MAL
		...(changes.score !== undefined ? { score: String(changes.score ? Math.max(1, Math.round(changes.score / 10)) : 0) } : {}),
		...(changes.timesRewatched !== undefined ? { num_times_rewatched: String(changes.timesRewatched) } : {}),
		...(changes.notes !== undefined ? { comments: changes.notes } : {}),
		// shortcut: a cleared date is not sent (MAL's clear value is unverified), so the old one comes back; send it once checked against the live API
		...(changes.dateStarted ? { start_date: changes.dateStarted } : {}),
		...(changes.dateCompleted ? { finish_date: changes.dateCompleted } : {}),
	};
}

/** MAL dates may be partial ("2024" / "2024-03"); keep only full days. */
function fullDate(value: string | null | undefined): string | null {
	return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

export function malListEntryRow(animeId: number, entry: MalListStatus): ListEntryInsert & { animeId: number } {
	const started = fullDate(entry.start_date);
	const completed = fullDate(entry.finish_date);
	return {
		animeId,
		status: mapMalStatus(entry.status),
		episodesWatched: entry.num_episodes_watched ?? 0,
		// stored on the app-wide 0-100 scale; MAL scores are 0-10
		score: entry.score && entry.score > 0 ? Math.round(entry.score * 10) : null,
		started,
		completed,
		lastUpdated: entry.updated_at ? new Date(entry.updated_at).toISOString() : new Date().toISOString(),
		timesRewatched: entry.num_times_rewatched ?? 0,
		rewatching: entry.is_rewatching ? 1 : 0,
		notes: entry.comments ?? "",
		dateStarted: started,
		dateCompleted: completed,
		remoteEntryId: null,
	};
}

const malPictureSchema = z.object({ medium: z.string().optional(), large: z.string().optional() }).nullable().optional();

const malAlternativeTitlesSchema = z
	.object({ synonyms: z.array(z.string()).optional(), en: z.string().optional(), ja: z.string().optional() })
	.nullable()
	.optional();

const malRelatedSchema = z.object({
	node: z.object({
		id: z.number(),
		title: z.string(),
		alternative_titles: malAlternativeTitlesSchema,
		main_picture: malPictureSchema,
		media_type: z.string().nullable().optional(),
		num_episodes: z.number().nullable().optional(),
		num_chapters: z.number().nullable().optional(),
	}),
	relation_type: z.string(),
});

export const malAnimeNodeSchema = z.object({
	id: z.number(),
	title: z.string(),
	main_picture: malPictureSchema,
	alternative_titles: malAlternativeTitlesSchema,
	start_date: z.string().nullable().optional(),
	end_date: z.string().nullable().optional(),
	synopsis: z.string().nullable().optional(),
	mean: z.number().nullable().optional(),
	rank: z.number().nullable().optional(),
	popularity: z.number().nullable().optional(),
	num_list_users: z.number().nullable().optional(),
	nsfw: z.string().nullable().optional(),
	media_type: z.string().nullable().optional(),
	status: z.string().nullable().optional(),
	genres: z
		.array(z.object({ name: z.string() }))
		.nullable()
		.optional(),
	num_episodes: z.number().nullable().optional(),
	start_season: z.object({ year: z.number(), season: z.string() }).nullable().optional(),
	broadcast: z.object({ day_of_the_week: z.string(), start_time: z.string().optional() }).nullable().optional(),
	average_episode_duration: z.number().nullable().optional(),
	studios: z
		.array(z.object({ name: z.string() }))
		.nullable()
		.optional(),
	related_anime: z.array(malRelatedSchema).nullable().optional(),
	related_manga: z.array(malRelatedSchema).nullable().optional(),
});

export type MalAnimeNode = z.infer<typeof malAnimeNodeSchema>;

export const malMangaNodeSchema = malAnimeNodeSchema.extend({ num_chapters: z.number().nullable().optional(), num_volumes: z.number().nullable().optional() });

export type MalMangaNode = z.infer<typeof malMangaNodeSchema>;

/** Every field the book page uses. */
/** Related titles with their format and length, so cards get their badges (MAL leaves anime→manga and manga→anime lists empty). */
export const MAL_RELATED_FIELDS = "related_anime{alternative_titles,media_type,num_episodes},related_manga{alternative_titles,media_type,num_chapters}";

export const MAL_MANGA_FIELDS = `id,title,main_picture,alternative_titles,start_date,end_date,synopsis,mean,rank,popularity,num_list_users,nsfw,media_type,status,genres,num_chapters,num_volumes,${MAL_RELATED_FIELDS}`;

/** Every field the unified anime row and discover cards use. */
export const MAL_ANIME_FIELDS =
	"id,title,main_picture,alternative_titles,start_date,end_date,synopsis,mean,rank,popularity,num_list_users,nsfw,media_type,status,genres,num_episodes,start_season,broadcast,average_episode_duration,studios";

function mapMalFormat(mediaType: string | null | undefined): string {
	switch (mediaType) {
		case "movie":
			return "Movie";
		case "ova":
			return "OVA";
		case "ona":
			return "ONA";
		case "special":
		case "tv_special":
			return "Special";
		case "music":
			return "Music";
		default:
			return "TV";
	}
}

function mapMalAiringStatus(status: string | null | undefined): string {
	switch (status) {
		case "currently_airing":
			return "Currently airing";
		case "not_yet_aired":
			return "Not yet released";
		default:
			return "Finished airing";
	}
}

function malBroadcast(node: MalAnimeNode): string | null {
	const slot = node.broadcast;
	if (!slot) {
		return null;
	}
	const day = slot.day_of_the_week.charAt(0).toUpperCase() + slot.day_of_the_week.slice(1);
	return slot.start_time ? `${day} ${slot.start_time} JST` : day;
}

function malTitles(node: Pick<MalAnimeNode, "title" | "alternative_titles">) {
	return { romaji: node.title, english: node.alternative_titles?.en ?? "", native: node.alternative_titles?.ja ?? "" };
}

export function toMalAnimeRow(node: MalAnimeNode, titleLanguage: TitleLanguage, now = Date.now()): AnimeInsert & { id: number } {
	const card = toMalCard(node);
	const broadcast = malBroadcast(node);
	return rowFromCard(card, titleLanguage, {
		synonyms: node.alternative_titles?.synonyms ?? [],
		durationMinutes: Math.round((node.average_episode_duration ?? 0) / 60),
		// MAL has no air times, only the weekly slot
		nextAiringAt: card.status === "Currently airing" ? nextBroadcastAt(broadcast, card.endDate, now) : null,
		broadcast,
		now,
	});
}

export function toMalCard(node: MalAnimeNode): AnilistMediaCardCached {
	return {
		id: node.id,
		titles: malTitles(node),
		coverUrl: node.main_picture?.large ?? node.main_picture?.medium ?? "",
		bannerUrl: "",
		episodes: node.num_episodes ?? 0,
		format: mapMalFormat(node.media_type),
		status: mapMalAiringStatus(node.status),
		season: node.start_season?.season.toUpperCase() ?? "",
		seasonYear: node.start_season?.year ?? null,
		averageScore: Math.round((node.mean ?? 0) * 10),
		popularity: node.num_list_users ?? 0,
		genres: (node.genres ?? []).map((genre) => genre.name),
		tags: [],
		ratedRank: node.rank ?? null,
		popularRank: node.popularity ?? null,
		producers: (node.studios ?? []).map((studio) => studio.name),
		synopsis: node.synopsis ?? "",
		startDate: node.start_date ?? null,
		endDate: node.end_date ?? null,
		trailerId: null,
		malId: null,
		isAdult: isAdultMedia(
			node.nsfw === "black",
			(node.genres ?? []).map((genre) => genre.name),
		),
		country: null,
	};
}

export function toMalRelated(node: MalAnimeNode, titleLanguage: TitleLanguage): RelatedMedia[] {
	const anime = (node.related_anime ?? []).map((item) => ({ item, mediaType: "ANIME" as const }));
	const manga = (node.related_manga ?? []).map((item) => ({ item, mediaType: "MANGA" as const }));
	return [...anime, ...manga].map(({ item, mediaType }) => ({
		id: item.node.id,
		mediaType,
		relationType: item.relation_type.toUpperCase(),
		title: pickTitle(malTitles(item.node), titleLanguage),
		coverUrl: item.node.main_picture?.large ?? item.node.main_picture?.medium ?? "",
		format: mediaType === "ANIME" ? mapMalFormat(item.node.media_type) : mapMalBookFormat(item.node.media_type),
		episodes: item.node.num_episodes ?? 0,
		chapters: mediaType === "MANGA" ? (item.node.num_chapters ?? null) : null,
	}));
}

function mapMalBookFormat(mediaType: string | null | undefined): string {
	switch (mediaType) {
		case "novel":
		case "light_novel":
			return "Novel";
		case "one_shot":
			return "One shot";
		case "manhwa":
			return "Manhwa";
		case "manhua":
			return "Manhua";
		default:
			return "Manga";
	}
}

function mapMalPublishing(status: string | null | undefined): string {
	switch (status) {
		case "currently_publishing":
			return "Publishing";
		case "finished":
			return "Finished";
		case "on_hiatus":
			return "Hiatus";
		case "discontinued":
			return "Cancelled";
		default:
			return "Not yet released";
	}
}

/** A MAL manga node in the book page's row shape. */
export function toMalBook(node: MalMangaNode, titleLanguage: TitleLanguage): BookResult {
	const titles = malTitles(node);
	const genres = (node.genres ?? []).map((genre) => genre.name);
	return {
		row: {
			id: node.id,
			title: pickTitle(titles, titleLanguage),
			titles: stringifyMediaTitles(titles, node.alternative_titles?.synonyms ?? []),
			type: mapMalBookFormat(node.media_type),
			episodes: 0,
			averageScore: Math.round((node.mean ?? 0) * 10),
			popularity: node.num_list_users ?? 0,
			isAdult: isAdultMedia(node.nsfw === "black", genres) ? 1 : 0,
			ratedRank: node.rank ?? null,
			popularRank: node.popularity ?? null,
			season: node.start_date?.slice(0, 4) ?? "",
			airingStatus: mapMalPublishing(node.status),
			genres: JSON.stringify(genres),
			tags: "[]",
			producers: "[]",
			synopsis: node.synopsis ?? "",
			startDate: node.start_date ?? null,
			endDate: node.end_date ?? null,
			coverUrl: node.main_picture?.large ?? node.main_picture?.medium ?? "",
			bannerUrl: "",
		},
		related: toMalRelated(node, titleLanguage),
		chapters: node.num_chapters ?? 0,
		volumes: node.num_volumes ?? 0,
	};
}

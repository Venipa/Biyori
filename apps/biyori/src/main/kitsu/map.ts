import { z } from "zod";
import { stringifyMediaTitles } from "../../lib/anime-titles";
import type { AnilistMediaCardCached } from "../../lib/schemas/anilist-media-card";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import type { RelatedMedia } from "../../lib/schemas/related-media";
import type { AnilistSeasonName } from "../../lib/schemas/seasons";
import { type ServicePrefs, titleLanguageFromService } from "../../lib/service-prefs";
import type { ListStatus } from "../../shared/list";
import { isAdultMedia, pickTitle } from "../anilist/map";
import type { AnimeInsert, ListEntryInsert } from "../db/types";
import { rowFromCard } from "../providers/card-row";
import type { BookResult, EntryChanges } from "../providers/types";

/** Every anime attribute the unified anime row and discover cards use. */
export const KITSU_ANIME_FIELDS =
	"canonicalTitle,titles,abbreviatedTitles,description,synopsis,averageRating,userCount,popularityRank,ratingRank,startDate,endDate,nextRelease,ageRating,subtype,status,posterImage,coverImage,episodeCount,episodeLength,nsfw,youtubeVideoId";
export const KITSU_SELF_PATH = "/users?filter[self]=true&fields[users]=name,avatar,coverImage,titleLanguagePreference,sfwFilter,sfwFilterPreference,ratingSystem";
export const KITSU_ENTRY_FIELDS = "status,progress,reconsuming,reconsumeCount,notes,private,ratingTwenty,startedAt,finishedAt,progressedAt,updatedAt,anime";

const refSchema = z.object({ type: z.string(), id: z.string() });

const resourceSchema = z.object({
	id: z.string(),
	type: z.string(),
	attributes: z.record(z.string(), z.unknown()).optional(),
	relationships: z
		.record(
			z.string(),
			z.object({
				data: z
					.union([refSchema, z.array(refSchema)])
					.nullable()
					.optional(),
			}),
		)
		.optional(),
});

export type KitsuResource = z.infer<typeof resourceSchema>;

/** One JSON:API document: `data` plus side-loaded `included` and the next page link. */
export const kitsuDocSchema = z.object({
	data: z.union([resourceSchema, z.array(resourceSchema)]),
	included: z.array(resourceSchema).optional(),
	links: z.object({ next: z.string().nullable().optional() }).optional(),
});

export type KitsuDoc = z.infer<typeof kitsuDocSchema>;

export function docList(doc: KitsuDoc): KitsuResource[] {
	return Array.isArray(doc.data) ? doc.data : [doc.data];
}

const imageSchema = z
	.object({ tiny: z.string().nullish(), small: z.string().nullish(), medium: z.string().nullish(), large: z.string().nullish(), original: z.string().nullish() })
	.nullish();

const animeAttributesSchema = z.object({
	canonicalTitle: z.string().nullish(),
	titles: z.record(z.string(), z.string().nullish()).nullish(),
	abbreviatedTitles: z.array(z.string()).nullish(),
	description: z.string().nullish(),
	synopsis: z.string().nullish(),
	averageRating: z.string().nullish(),
	userCount: z.number().nullish(),
	popularityRank: z.number().nullish(),
	ratingRank: z.number().nullish(),
	startDate: z.string().nullish(),
	endDate: z.string().nullish(),
	nextRelease: z.string().nullish(),
	ageRating: z.string().nullish(),
	subtype: z.string().nullish(),
	status: z.string().nullish(),
	posterImage: imageSchema,
	coverImage: imageSchema,
	episodeCount: z.number().nullish(),
	episodeLength: z.number().nullish(),
	nsfw: z.boolean().nullish(),
	youtubeVideoId: z.string().nullish(),
});

export type KitsuAnime = z.infer<typeof animeAttributesSchema> & { id: number; genres: string[]; malId?: number | null; anilistId?: number | null };

/** Manga attributes share the anime names (titles, images, ranks); counts are chapters and volumes. */
const mangaAttributesSchema = animeAttributesSchema.extend({ chapterCount: z.number().nullish(), volumeCount: z.number().nullish() });

/** Every manga attribute the book page uses; also asked for related manga so their covers show. */
export const KITSU_MANGA_FIELDS =
	"canonicalTitle,titles,abbreviatedTitles,description,synopsis,averageRating,userCount,popularityRank,ratingRank,startDate,endDate,ageRating,subtype,status,posterImage,coverImage,chapterCount,volumeCount";

const entryAttributesSchema = z.object({
	status: z.enum(["current", "planned", "completed", "on_hold", "dropped"]).nullish(),
	progress: z.number().nullish(),
	reconsuming: z.boolean().nullish(),
	reconsumeCount: z.number().nullish(),
	notes: z.string().nullish(),
	private: z.boolean().nullish(),
	ratingTwenty: z.number().nullish(),
	startedAt: z.string().nullish(),
	finishedAt: z.string().nullish(),
	progressedAt: z.string().nullish(),
	updatedAt: z.string().nullish(),
});

export type KitsuEntryAttributes = z.infer<typeof entryAttributesSchema>;

const userAttributesSchema = z.object({
	name: z.string().nullish(),
	avatar: imageSchema,
	coverImage: imageSchema,
	titleLanguagePreference: z.string().nullish(),
	sfwFilter: z.boolean().nullish(),
	sfwFilterPreference: z.string().nullish(),
	ratingSystem: z.string().nullish(),
});

export type KitsuUser = { id: number; name: string; avatarUrl: string; bannerUrl: string; prefs: ServicePrefs };

export function toKitsuUser(resource: KitsuResource): KitsuUser {
	const attributes = userAttributesSchema.parse(resource.attributes ?? {});
	const avatar = attributes.avatar;
	// sfwFilterPreference (sfw / nsfw_sometimes / nsfw_everywhere) is the newer field; sfwFilter (true = hide) the older one
	const showAdult = attributes.sfwFilterPreference ? attributes.sfwFilterPreference !== "sfw" : attributes.sfwFilter == null ? null : !attributes.sfwFilter;
	return {
		id: Number(resource.id),
		name: attributes.name ?? "",
		// large is 200 px, medium 100: the recap draws it big
		avatarUrl: avatar?.large ?? avatar?.medium ?? avatar?.small ?? avatar?.original ?? "",
		bannerUrl: attributes.coverImage?.large ?? attributes.coverImage?.original ?? "",
		prefs: { titleLanguage: titleLanguageFromService(attributes.titleLanguagePreference), showAdult, ratingSystem: attributes.ratingSystem ?? null },
	};
}

function refs(resource: KitsuResource, name: string): z.infer<typeof refSchema>[] {
	const data = resource.relationships?.[name]?.data;
	return data ? (Array.isArray(data) ? data : [data]) : [];
}

function findIncluded(included: KitsuResource[] | undefined, ref: { type: string; id: string }): KitsuResource | undefined {
	return included?.find((item) => item.type === ref.type && item.id === ref.id);
}

/** Anime with genres from side-loaded `categories` (empty when not included). */
function kitsuGenres(resource: KitsuResource, included?: KitsuResource[]): string[] {
	return refs(resource, "categories").flatMap((ref) => {
		const title = findIncluded(included, ref)?.attributes?.title;
		return typeof title === "string" ? [title] : [];
	});
}

/** The title's id on another site, from side-loaded `mappings`. */
function mappedId(resource: KitsuResource, included: KitsuResource[] | undefined, site: "myanimelist/anime" | "anilist/anime"): number | null {
	for (const ref of refs(resource, "mappings")) {
		const attributes = findIncluded(included, ref)?.attributes;
		const id = attributes?.externalSite === site ? Number(attributes.externalId) : 0;
		if (Number.isInteger(id) && id > 0) {
			return id;
		}
	}
	return null;
}

export function toKitsuAnime(resource: KitsuResource, included?: KitsuResource[]): KitsuAnime {
	return {
		...animeAttributesSchema.parse(resource.attributes ?? {}),
		id: Number(resource.id),
		genres: kitsuGenres(resource, included),
		malId: mappedId(resource, included, "myanimelist/anime"),
		anilistId: mappedId(resource, included, "anilist/anime"),
	};
}

export function mapKitsuStatus(status: KitsuEntryAttributes["status"]): ListStatus {
	switch (status) {
		case "completed":
			return "Completed";
		case "on_hold":
			return "On hold";
		case "dropped":
			return "Dropped";
		case "planned":
			return "Plan to watch";
		default:
			return "Currently watching";
	}
}

/** Rewatching is `current` + `reconsuming` on Kitsu. */
export function toKitsuStatus(status: ListStatus, rewatching: boolean): NonNullable<KitsuEntryAttributes["status"]> {
	if (rewatching) {
		return "current";
	}
	switch (status) {
		case "Completed":
			return "completed";
		case "On hold":
			return "on_hold";
		case "Dropped":
			return "dropped";
		case "Plan to watch":
			return "planned";
		default:
			return "current";
	}
}

/** app 0-100 -> Kitsu ratingTwenty (2-20, null = unrated) */
export function toRatingTwenty(score: number | null): number | null {
	return score ? Math.min(20, Math.max(2, Math.round(score / 5))) : null;
}

export function fromRatingTwenty(rating: number | null | undefined): number | null {
	return rating ? rating * 5 : null;
}

/** Kitsu stores list dates as UTC midnight; the date part is the day (same as Taiga and the Kitsu site). */
export function kitsuLocalDay(value: string | null | undefined): string | null {
	const day = value?.slice(0, 10) ?? "";
	return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/** "YYYY-MM-DD" -> UTC midnight, the form Kitsu itself writes. */
export function toKitsuDate(day: string | null): string | null {
	return day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? `${day}T00:00:00.000Z` : null;
}

export function kitsuListEntryRow(animeId: number, entryId: string, entry: KitsuEntryAttributes): ListEntryInsert & { animeId: number } {
	const started = kitsuLocalDay(entry.startedAt);
	const completed = kitsuLocalDay(entry.finishedAt);
	const updated = entry.progressedAt ?? entry.updatedAt;
	return {
		animeId,
		status: mapKitsuStatus(entry.status),
		episodesWatched: entry.progress ?? 0,
		score: fromRatingTwenty(entry.ratingTwenty),
		started,
		completed,
		lastUpdated: updated ? new Date(updated).toISOString() : new Date().toISOString(),
		timesRewatched: entry.reconsumeCount ?? 0,
		rewatching: entry.reconsuming ? 1 : 0,
		notes: entry.notes ?? "",
		dateStarted: started,
		dateCompleted: completed,
		remoteEntryId: Number(entryId),
		private: entry.private ? 1 : 0,
	};
}

export function parseKitsuEntry(resource: KitsuResource): KitsuEntryAttributes {
	return entryAttributesSchema.parse(resource.attributes ?? {});
}

export function kitsuEntryAnimeId(resource: KitsuResource): number | null {
	const ref = refs(resource, "anime")[0];
	return ref ? Number(ref.id) : null;
}

/** PATCH/POST attributes; Kitsu keeps what is left out. changes.score is 0-100. */
export function kitsuEntryAttributes(changes: EntryChanges) {
	return {
		status: changes.status && toKitsuStatus(changes.status, changes.rewatching ?? false),
		progress: changes.progress,
		reconsuming: changes.rewatching,
		reconsumeCount: changes.timesRewatched,
		notes: changes.notes,
		// null clears the value, undefined leaves it alone
		ratingTwenty: changes.score === undefined ? undefined : toRatingTwenty(changes.score),
		startedAt: changes.dateStarted === undefined ? undefined : toKitsuDate(changes.dateStarted),
		finishedAt: changes.dateCompleted === undefined ? undefined : toKitsuDate(changes.dateCompleted),
	};
}

const SEASON_BY_MONTH: AnilistSeasonName[] = ["WINTER", "WINTER", "SPRING", "SPRING", "SPRING", "SUMMER", "SUMMER", "SUMMER", "FALL", "FALL", "FALL", "WINTER"];

/** Kitsu's own split (checked against filter[season]): Dec-Feb is winter of the next year. */
export function kitsuSeason(startDate: string | null | undefined): { season: AnilistSeasonName; year: number } | null {
	const match = startDate ? /^(\d{4})-(\d{2})/.exec(startDate) : null;
	if (!match) {
		return null;
	}
	const month = Number(match[2]);
	return { season: SEASON_BY_MONTH[month - 1] ?? "WINTER", year: Number(match[1]) + (month === 12 ? 1 : 0) };
}

function mapKitsuFormat(subtype: string | null | undefined): string {
	switch (subtype) {
		case "movie":
			return "Movie";
		case "OVA":
			return "OVA";
		case "ONA":
			return "ONA";
		case "special":
			return "Special";
		case "music":
			return "Music";
		default:
			return "TV";
	}
}

function mapKitsuAiringStatus(status: string | null | undefined): string {
	switch (status) {
		case "current":
			return "Currently airing";
		case "upcoming":
		case "unreleased":
		case "tba":
			return "Not yet released";
		default:
			return "Finished airing";
	}
}

function kitsuTitles(anime: Pick<KitsuAnime, "titles" | "canonicalTitle">) {
	const titles = anime.titles ?? {};
	return { romaji: titles.en_jp ?? anime.canonicalTitle ?? "", english: titles.en ?? titles.en_us ?? "", native: titles.ja_jp ?? "" };
}

function averageScore(anime: KitsuAnime): number {
	const value = Math.round(Number(anime.averageRating ?? 0));
	return Number.isFinite(value) ? value : 0;
}

function isAdult(anime: KitsuAnime): boolean {
	return isAdultMedia(anime.ageRating === "R18" || anime.nsfw === true, anime.genres);
}

function posterUrl(anime: KitsuAnime): string {
	// newer uploads only have `original` (a signed link that expires after 15 minutes)
	return anime.posterImage?.large ?? anime.posterImage?.medium ?? anime.posterImage?.original ?? "";
}

function bannerUrl(anime: KitsuAnime): string {
	return anime.coverImage?.large ?? anime.coverImage?.original ?? "";
}

function isoOrNull(value: string | null | undefined): string | null {
	const date = value ? new Date(value) : null;
	return date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
}

export function toKitsuAnimeRow(anime: KitsuAnime, titleLanguage: TitleLanguage, now = Date.now()): AnimeInsert & { id: number } {
	const card = toKitsuCard(anime);
	return rowFromCard(card, titleLanguage, {
		synonyms: anime.abbreviatedTitles ?? [],
		durationMinutes: anime.episodeLength ?? 0,
		// Kitsu can keep a next release on finished shows; it only means something while airing
		nextAiringAt: card.status === "Finished airing" ? null : isoOrNull(anime.nextRelease),
		broadcast: null,
		now,
	});
}

export function toKitsuCard(anime: KitsuAnime): AnilistMediaCardCached {
	const season = kitsuSeason(anime.startDate);
	return {
		id: anime.id,
		titles: kitsuTitles(anime),
		coverUrl: posterUrl(anime),
		bannerUrl: bannerUrl(anime),
		episodes: anime.episodeCount ?? 0,
		format: mapKitsuFormat(anime.subtype),
		status: mapKitsuAiringStatus(anime.status),
		season: season?.season ?? "",
		seasonYear: season?.year ?? null,
		averageScore: averageScore(anime),
		popularity: anime.userCount ?? 0,
		genres: anime.genres,
		tags: [],
		ratedRank: anime.ratingRank ?? null,
		popularRank: anime.popularityRank ?? null,
		producers: [],
		synopsis: anime.description ?? anime.synopsis ?? "",
		startDate: anime.startDate ?? null,
		endDate: anime.endDate ?? null,
		trailerId: anime.youtubeVideoId ?? null,
		malId: anime.malId ?? null,
		anilistId: anime.anilistId ?? null,
		isAdult: isAdult(anime),
		country: null,
	};
}

const RELATION_TYPE: Record<string, string> = {
	parent_story: "PARENT",
	full_story: "PARENT",
	spinoff: "SPIN_OFF",
	alternative_setting: "ALTERNATIVE",
	alternative_version: "ALTERNATIVE",
};

/** Related titles from side-loaded `mediaRelationships.destination`. */
export function toKitsuRelated(resource: KitsuResource, included: KitsuResource[] | undefined, titleLanguage: TitleLanguage): RelatedMedia[] {
	return refs(resource, "mediaRelationships").flatMap((ref) => {
		const relation = findIncluded(included, ref);
		const role = relation?.attributes?.role;
		const target = relation ? refs(relation, "destination")[0] : undefined;
		if (!relation || typeof role !== "string" || !target || (target.type !== "anime" && target.type !== "manga")) {
			return [];
		}
		const destination = findIncluded(included, target);
		const attributes = mangaAttributesSchema.safeParse(destination?.attributes ?? {});
		const media = attributes.success ? attributes.data : {};
		return [
			{
				id: Number(target.id),
				mediaType: target.type === "anime" ? ("ANIME" as const) : ("MANGA" as const),
				relationType: RELATION_TYPE[role] ?? role.toUpperCase(),
				title: pickTitle(kitsuTitles(media), titleLanguage),
				coverUrl: media.posterImage?.large ?? media.posterImage?.medium ?? media.posterImage?.original ?? "",
				format: target.type === "anime" ? mapKitsuFormat(media.subtype) : mapKitsuBookFormat(media.subtype),
				episodes: media.episodeCount ?? 0,
				chapters: media.chapterCount ?? null,
			},
		];
	});
}

function mapKitsuBookFormat(subtype: string | null | undefined): string {
	switch (subtype) {
		case "novel":
			return "Novel";
		case "oneshot":
			return "One shot";
		case "manhwa":
			return "Manhwa";
		case "manhua":
			return "Manhua";
		default:
			return "Manga";
	}
}

function mapKitsuPublishing(status: string | null | undefined): string {
	switch (status) {
		case "current":
			return "Publishing";
		case "finished":
			return "Finished";
		default:
			return "Not yet released";
	}
}

/** A Kitsu manga document (with side-loaded categories and relations) in the book page's row shape. */
export function toKitsuBook(resource: KitsuResource, included: KitsuResource[] | undefined, titleLanguage: TitleLanguage): BookResult {
	const manga = { ...mangaAttributesSchema.parse(resource.attributes ?? {}), id: Number(resource.id), genres: kitsuGenres(resource, included) };
	const titles = kitsuTitles(manga);
	return {
		row: {
			id: manga.id,
			title: pickTitle(titles, titleLanguage),
			titles: stringifyMediaTitles(titles, manga.abbreviatedTitles ?? []),
			type: mapKitsuBookFormat(manga.subtype),
			episodes: 0,
			averageScore: averageScore(manga),
			popularity: manga.userCount ?? 0,
			isAdult: isAdult(manga) ? 1 : 0,
			ratedRank: manga.ratingRank ?? null,
			popularRank: manga.popularityRank ?? null,
			season: manga.startDate?.slice(0, 4) ?? "",
			airingStatus: mapKitsuPublishing(manga.status),
			genres: JSON.stringify(manga.genres),
			tags: "[]",
			producers: "[]",
			synopsis: manga.description ?? manga.synopsis ?? "",
			startDate: manga.startDate ?? null,
			endDate: manga.endDate ?? null,
			coverUrl: posterUrl(manga),
			bannerUrl: bannerUrl(manga),
		},
		related: toKitsuRelated(resource, included, titleLanguage),
		chapters: manga.chapterCount ?? 0,
		volumes: manga.volumeCount ?? 0,
	};
}

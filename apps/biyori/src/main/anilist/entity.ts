import { z } from "zod";
import { pickTitle } from "../../lib/anime-titles";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import type { Character, CharacterMedia, Credit, CreditTab, EntityDate, EntityMedia, EntityPage, Favourite, Person, Studio } from "../../lib/schemas/entity";
import { isAdultMedia, mapAnilistStatus, mapFormat } from "./map";

// AniList returns 25 at most for these lists, whatever is asked
export const ENTITY_PAGE_SIZE = { media: 25, credits: 24 } as const;
export const ENTITY_SORT = { newest: "START_DATE_DESC", popular: "POPULARITY_DESC", score: "SCORE_DESC" } as const;

const MEDIA = `id type isAdult genres title { romaji english native } format startDate { year } averageScore coverImage { extraLarge large } mediaListEntry { status }`;
const PAGE = "pageInfo { hasNextPage }";
const CREDIT_CHARACTER = "id name { full native } image { medium } favourites isFavourite";

export const STUDIO = `
query ($id: Int, $sort: [MediaSort], $onList: Boolean, $isMain: Boolean, $page: Int, $perPage: Int) {
  Studio(id: $id) {
    id name isAnimationStudio siteUrl
    media(sort: $sort, onList: $onList, isMain: $isMain, page: $page, perPage: $perPage) { ${PAGE} nodes { ${MEDIA} } }
  }
}
`;

export const PERSON = `
query ($id: Int) {
  Staff(id: $id) {
    id name { full native } image { large } primaryOccupations description(asHtml: true) age
    dateOfBirth { year month day } dateOfDeath { year month day } homeTown yearsActive bloodType siteUrl
    characterMedia(perPage: 1) { edges { characterRole } }
    staffMedia(perPage: 1) { edges { staffRole } }
  }
}
`;

export const VOICE_CREDITS = `
query ($id: Int, $sort: [MediaSort], $onList: Boolean, $page: Int, $perPage: Int) {
  Staff(id: $id) {
    characterMedia(sort: $sort, onList: $onList, page: $page, perPage: $perPage) {
      ${PAGE}
      edges { characterRole characters { ${CREDIT_CHARACTER} } node { ${MEDIA} } }
    }
  }
}
`;

/** The characters with the most favourites first; `media` is only what this person voices them in. AniList has no "on my list" here. */
export const FAVOURITE_CREDITS = `
query ($id: Int, $page: Int, $perPage: Int) {
  Staff(id: $id) {
    characters(sort: [FAVOURITES_DESC, ID], page: $page, perPage: $perPage) { ${PAGE} edges { role node { ${CREDIT_CHARACTER} } media { popularity ${MEDIA} } } }
  }
}
`;

export const STAFF_CREDITS = `
query ($id: Int, $sort: [MediaSort], $onList: Boolean, $page: Int, $perPage: Int) {
  Staff(id: $id) {
    staffMedia(sort: $sort, onList: $onList, page: $page, perPage: $perPage) { ${PAGE} edges { staffRole node { ${MEDIA} } } }
  }
}
`;

export const CHARACTER = `
query ($id: Int, $page: Int, $perPage: Int) {
  Character(id: $id) {
    id name { full native alternative alternativeSpoiler } image { large } description(asHtml: true) gender age bloodType
    dateOfBirth { year month day } siteUrl
    media(sort: [POPULARITY_DESC], page: $page, perPage: $perPage) {
      ${PAGE}
      edges { voiceActorRoles { voiceActor { id name { full native } languageV2 image { medium } } } node { ${MEDIA} } }
    }
  }
}
`;

export const CHARACTER_FAVOURITE = `
query ($id: Int) {
  Character(id: $id) { favourites isFavourite }
}
`;

/** AniList takes at most 8 pages in one request. */
const FAVOURITE_PAGES = 8;

/** The viewer's favourite characters, 200 per request, from page `first` on. */
export const favouriteCharactersQuery = (first: number) => `
query ($userId: Int) {
  User(id: $userId) {
    favourites {
      ${Array.from({ length: FAVOURITE_PAGES }, (_, index) => `p${index}: characters(page: ${first + index}, perPage: 25) { ${PAGE} nodes { id } }`).join("\n      ")}
    }
  }
}
`;

/** Every favourite character of the viewer. */
export async function loadFavouriteCharacters(ask: (query: string) => Promise<unknown>): Promise<Set<number>> {
	const ids = new Set<number>();
	for (let first = 1; ; first += FAVOURITE_PAGES) {
		const pages = Object.values(favouritePages.parse(await ask(favouriteCharactersQuery(first))).User.favourites);
		for (const node of pages.flatMap((page) => valid(page?.nodes, z.object({ id: z.number() })))) {
			ids.add(node.id);
		}
		if (!pages.at(-1)?.pageInfo?.hasNextPage) {
			return ids;
		}
	}
}

export const TOGGLE_CHARACTER_FAVOURITE = `
mutation ($id: Int) {
  ToggleFavourite(characterId: $id) { characters(perPage: 1) { pageInfo { total } } }
}
`;

const text = z
	.string()
	.nullish()
	.transform((value) => value?.trim() ?? "");
const flag = z.boolean().nullish();

const mediaSchema = z.object({
	id: z.number(),
	type: z.enum(["ANIME", "MANGA"]),
	isAdult: flag,
	genres: z.array(z.string()).nullish(),
	title: z.object({ romaji: z.string().nullish(), english: z.string().nullish(), native: z.string().nullish() }),
	format: z.string().nullish(),
	startDate: z.object({ year: z.number().nullish() }).nullish(),
	averageScore: z.number().nullish(),
	coverImage: z.object({ extraLarge: z.string().nullish(), large: z.string().nullish() }).nullish(),
	mediaListEntry: z.object({ status: z.string().nullish() }).nullish(),
});

export type MediaOptions = { titleLanguage: TitleLanguage; showAdult: boolean };

/** Null for a title that does not parse, or an adult one while those are hidden. */
function toMedia(raw: unknown, { titleLanguage, showAdult }: MediaOptions): EntityMedia | null {
	const parsed = mediaSchema.safeParse(raw);
	if (!parsed.success || (!showAdult && isAdultMedia(parsed.data.isAdult, parsed.data.genres))) {
		return null;
	}
	const media = parsed.data;
	const status = media.mediaListEntry?.status;
	return {
		id: media.id,
		mediaType: media.type,
		title: pickTitle(media.title, titleLanguage),
		coverUrl: media.coverImage?.extraLarge || media.coverImage?.large || "",
		format: mapFormat(media.format),
		year: media.startDate?.year ?? null,
		score: media.averageScore ?? 0,
		status: status ? mapAnilistStatus(status) : null,
	};
}

const personSchema = z
	.object({ id: z.number(), name: z.object({ full: text, native: text }), image: z.object({ medium: z.string().nullish() }).nullish(), languageV2: text })
	.transform(({ id, name, image, languageV2 }) => ({ id, name: name.full || name.native, imageUrl: image?.medium ?? "", language: languageV2 }))
	.refine((person) => person.name !== "");

const favouriteShape = { favourites: z.number().nullish(), isFavourite: flag };
const toFavouriteState = (raw: { favourites?: number | null; isFavourite?: boolean | null }): Favourite => ({ count: raw.favourites ?? 0, isFavourite: !!raw.isFavourite });

export const toFavourite = (raw: unknown): Favourite => toFavouriteState(z.object(favouriteShape).parse(raw));

const creditCharacter = z
	.object({ id: z.number(), name: z.object({ full: text, native: text }), image: z.object({ medium: z.string().nullish() }).nullish(), ...favouriteShape })
	.transform(({ id, name, image, ...favourite }) => ({ id, name: name.full || name.native, imageUrl: image?.medium ?? "", favourite: toFavouriteState(favourite) }))
	.refine((character) => character.name !== "");

/** AniList lists hold nulls and deleted entries: each is dropped on its own. */
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const valid = <T>(value: unknown, schema: z.ZodType<T>): T[] =>
	list(value).flatMap((item) => {
		const parsed = schema.safeParse(item);
		return parsed.success ? [parsed.data] : [];
	});

type RawConnection = { pageInfo?: { hasNextPage?: boolean | null } | null; nodes?: unknown; edges?: unknown } | null | undefined;

const toPage = <T>(raw: RawConnection, items: T[], page: number): EntityPage<T> => ({ items, page, hasNextPage: !!raw?.pageInfo?.hasNextPage });

const favouritePages = z.object({
	User: z.object({ favourites: z.record(z.string(), z.object({ pageInfo: z.object({ hasNextPage: flag }).nullish(), nodes: z.unknown() }).nullable()) }),
});

const studioShape = z.object({ id: z.number(), name: z.string(), isAnimationStudio: flag, siteUrl: text, media: z.unknown() });

export function toStudioPage(raw: unknown, page: number, options: MediaOptions): EntityPage<EntityMedia> & { studio: Studio } {
	const { media, isAnimationStudio, ...studio } = studioShape.parse(raw);
	const connection = media as RawConnection;
	const items = list(connection?.nodes).flatMap((node) => toMedia(node, options) ?? []);
	return { studio: { ...studio, isAnimationStudio: !!isAnimationStudio }, ...toPage(connection, items, page) };
}

const creditEdge = z.object({ characterRole: text, staffRole: text, characters: z.unknown().optional(), node: z.unknown() });

export function toCreditPage(raw: RawConnection, tab: CreditTab, page: number, options: MediaOptions): EntityPage<Credit> {
	const items = valid(raw?.edges, creditEdge).flatMap(({ characterRole, staffRole, characters, node }): Credit[] => {
		const media = toMedia(node, options);
		if (!media) {
			return [];
		}
		if (tab === "staff") {
			return [{ key: String(media.id), media, character: null, detail: staffRole }];
		}
		return valid(characters, creditCharacter).map((character) => ({
			key: `${media.id}-${character.id}`,
			media,
			character,
			detail: characterRole,
		}));
	});
	return toPage(raw, items, page);
}

const favouriteEdge = z.object({ role: text, node: creditCharacter, media: z.unknown() });
const popularitySchema = z.object({ popularity: z.number().nullish() });

/** One card per character, on their most popular title. */
export function toFavouriteCreditPage(raw: RawConnection, onList: boolean, page: number, options: MediaOptions): EntityPage<Credit> {
	const items = valid(raw?.edges, favouriteEdge).flatMap(({ role, node: character, media: titles }): Credit[] => {
		const [top, ...others] = list(titles)
			.flatMap((title) => {
				const media = toMedia(title, options);
				return media && (!onList || media.status) ? [{ media, popularity: popularitySchema.parse(title).popularity ?? 0 }] : [];
			})
			.sort((a, b) => b.popularity - a.popularity);
		return top ? [{ key: `${top.media.id}-${character.id}`, media: top.media, character, detail: role, moreTitles: others.length }] : [];
	});
	return toPage(raw, items, page);
}

const dateSchema = z
	.object({ year: z.number().nullish(), month: z.number().nullish(), day: z.number().nullish() })
	.nullish()
	.transform((date): EntityDate | null => (date?.year || date?.month ? { year: date.year ?? null, month: date.month ?? null, day: date.day ?? null } : null));

const strings = z
	.array(z.string().nullable())
	.nullish()
	.transform((items) => (items ?? []).flatMap((item) => item?.trim() || []));

const profile = {
	id: z.number(),
	image: z.object({ large: z.string().nullish() }).nullish(),
	description: text,
	siteUrl: text,
	bloodType: text,
	dateOfBirth: dateSchema,
};

const staffShape = z.object({
	...profile,
	name: z.object({ full: text, native: text }),
	primaryOccupations: strings,
	age: z.number().nullish(),
	dateOfDeath: dateSchema,
	homeTown: text,
	yearsActive: z.array(z.number()).nullish(),
	characterMedia: z.object({ edges: z.array(z.unknown()).nullish() }).nullish(),
	staffMedia: z.object({ edges: z.array(z.unknown()).nullish() }).nullish(),
});

export function toPerson(raw: unknown): Person {
	const staff = staffShape.parse(raw);
	return {
		id: staff.id,
		name: staff.name.full || staff.name.native,
		native: staff.name.native,
		imageUrl: staff.image?.large ?? "",
		descriptionHtml: staff.description,
		siteUrl: staff.siteUrl,
		occupations: staff.primaryOccupations,
		age: staff.age ?? null,
		born: staff.dateOfBirth,
		died: staff.dateOfDeath,
		homeTown: staff.homeTown,
		yearsActive: staff.yearsActive ?? [],
		bloodType: staff.bloodType,
		hasVoiceRoles: !!staff.characterMedia?.edges?.length,
		hasStaffWork: !!staff.staffMedia?.edges?.length,
	};
}

const characterShape = z.object({
	...profile,
	name: z.object({ full: text, native: text, alternative: strings, alternativeSpoiler: strings }),
	gender: text,
	age: text,
	media: z.unknown(),
});

const characterEdge = z.object({ voiceActorRoles: z.unknown(), node: z.unknown() });
const voiceRole = z.object({ voiceActor: personSchema });

export function toCharacterPage(raw: unknown, page: number, options: MediaOptions): EntityPage<CharacterMedia> & { character: Character } {
	const { media: connection, ...character } = characterShape.parse(raw);
	const media = connection as RawConnection;
	const items = valid(media?.edges, characterEdge).flatMap(({ voiceActorRoles, node }) => {
		const title = toMedia(node, options);
		return title ? [{ media: title, actors: valid(voiceActorRoles, voiceRole).map((role) => role.voiceActor) }] : [];
	});
	return {
		character: {
			id: character.id,
			name: character.name.full || character.name.native,
			native: character.name.native,
			imageUrl: character.image?.large ?? "",
			descriptionHtml: character.description,
			siteUrl: character.siteUrl,
			otherNames: character.name.alternative,
			spoilerNames: character.name.alternativeSpoiler,
			gender: character.gender,
			age: character.age,
			born: character.dateOfBirth,
			bloodType: character.bloodType,
		},
		...toPage(media, items, page),
	};
}

import { z } from "zod";
import type { ListStatus } from "../../shared/list";

const id = z.number().int().positive();
const cursor = z.number().int().positive().default(1);
const sort = z.enum(["newest", "popular"]);

export const studioSchema = z.object({ id, sort: z.enum([...sort.options, "score"]), onList: z.boolean(), producer: z.boolean(), cursor });
export const personSchema = z.object({ id });
/** "favourites" sorts the characters, not the titles: voice roles only. */
const creditSort = z.enum([...sort.options, "favourites"]);
export const creditsSchema = z.object({ id, tab: z.enum(["voice", "staff"]), sort: creditSort, onList: z.boolean(), cursor });
export const characterSchema = z.object({ id, cursor });
export const setCharacterFavouriteSchema = z.object({ id, isFavourite: z.boolean() });

export type SetCharacterFavourite = z.infer<typeof setCharacterFavouriteSchema>;
export type StudioSort = z.infer<typeof studioSchema>["sort"];
export type CreditTab = z.infer<typeof creditsSchema>["tab"];
export type CreditSort = z.infer<typeof creditSort>;

export type EntityMedia = {
	id: number;
	mediaType: "ANIME" | "MANGA";
	title: string;
	coverUrl: string;
	format: string;
	year: number | null;
	/** 0 = no score yet */
	score: number;
	status: ListStatus | null;
};

export type EntityPerson = { id: number; name: string; imageUrl: string };
export type Favourite = { count: number; isFavourite: boolean };
export type CreditCharacter = EntityPerson & { favourite: Favourite };
export type VoiceActor = EntityPerson & { language: string };

/** One role card: a character (voice roles) or a job (staff work) on a title. */
export type Credit = {
	key: string;
	media: EntityMedia;
	character: CreditCharacter | null;
	detail: string;
	/** how many more titles the character is in, when it has one card for all of them */
	moreTitles?: number;
};
export type CharacterMedia = { media: EntityMedia; actors: VoiceActor[] };

export type EntityPage<T> = { items: T[]; page: number; hasNextPage: boolean };

/** Parts of a date, any of them unknown. */
export type EntityDate = { year: number | null; month: number | null; day: number | null };

type Profile = { id: number; name: string; native: string; imageUrl: string; descriptionHtml: string; siteUrl: string };

export type Studio = { id: number; name: string; isAnimationStudio: boolean; siteUrl: string };
export type Person = Profile & {
	occupations: string[];
	age: number | null;
	born: EntityDate | null;
	died: EntityDate | null;
	homeTown: string;
	yearsActive: number[];
	bloodType: string;
	hasVoiceRoles: boolean;
	hasStaffWork: boolean;
};
export type Character = Profile & {
	otherNames: string[];
	spoilerNames: string[];
	gender: string;
	age: string;
	born: EntityDate | null;
	bloodType: string;
	favourite: Favourite;
};

/** The count and state of one AniList answer belong together, so an outdated count is corrected along with the state. */
export const withFavourite = (answer: Favourite, isFavourite: boolean): Favourite => ({
	count: answer.count + Number(isFavourite) - Number(answer.isFavourite),
	isFavourite,
});

/** Cards of one title and character (or title) become one, their jobs joined: AniList lists a title once per job, also across pages. */
export function mergeCredits(credits: Credit[]): Credit[] {
	const merged = new Map<string, Credit>();
	for (const credit of credits) {
		const known = merged.get(credit.key);
		if (!known) {
			merged.set(credit.key, credit);
			// whole jobs only: "Director" is not part of "Episode Director", and "Storyboard (eps 1, 2)" has a comma of its own
		} else if (credit.detail && !`, ${known.detail}, `.includes(`, ${credit.detail}, `)) {
			merged.set(credit.key, { ...known, detail: [known.detail, credit.detail].filter(Boolean).join(", ") });
		}
	}
	return [...merged.values()];
}

/** Titles once each, and every actor once: Japanese first, then by language. */
export function mergeCharacterMedia(items: CharacterMedia[]): { media: EntityMedia[]; actors: VoiceActor[] } {
	const media = new Map(items.map((item) => [item.media.id, item.media]));
	const actors = new Map(items.flatMap((item) => item.actors).map((actor) => [`${actor.id}-${actor.language}`, actor]));
	const rank = (actor: VoiceActor) => (actor.language === "Japanese" ? 0 : 1);
	return { media: [...media.values()], actors: [...actors.values()].sort((a, b) => rank(a) - rank(b) || a.language.localeCompare(b.language)) };
}

/** AniList writes "17-" for a character who is 17 when the story starts. */
export function characterAge(age: string): { value: string; initial: boolean } {
	const start = /^(\d+)\s*-$/.exec(age.trim())?.[1];
	return { value: start ?? age, initial: start != null };
}

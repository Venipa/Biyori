import {
	type Credit,
	characterFavouriteSchema,
	characterSchema,
	creditsSchema,
	type EntityPage,
	personSchema,
	setCharacterFavouriteSchema,
	studioSchema,
} from "../../lib/schemas/entity";
import {
	CHARACTER,
	CHARACTER_FAVOURITE,
	ENTITY_PAGE_SIZE,
	ENTITY_SORT,
	FAVOURITE_CREDITS,
	loadFavouriteCharacters,
	PERSON,
	STAFF_CREDITS,
	STUDIO,
	TOGGLE_CHARACTER_FAVOURITE,
	toCharacterPage,
	toCreditPage,
	toFavourite,
	toFavouriteCreditPage,
	toPerson,
	toStudioPage,
	VOICE_CREDITS,
} from "../anilist/entity";
import { createFavouriteCharacters, withFavourite } from "../anilist/favourite-characters";
import { loadAppSettings } from "../settings";
import { t as trpc } from "../trpc";
import { request, requestDaily } from "./community";

const favouriteCharacters = createFavouriteCharacters((userId) => loadFavouriteCharacters(async (query) => (await request<unknown>(query, { userId })).data));

/** Never from disk: the state may have changed on AniList's website. */
async function loadFavourite(id: number, signal?: AbortSignal) {
	const { data, userId } = await request<{ Character: unknown }>(CHARACTER_FAVOURITE, { id }, signal);
	const ids = await favouriteCharacters.ids(userId, true);
	return { favourite: withFavourite(toFavourite(data.Character), ids.has(id)), userId };
}

/** The roles, kept for a day, with today's favourites. */
async function withFavourites(page: EntityPage<Credit>, userId: number): Promise<EntityPage<Credit>> {
	// the roles matter more than the hearts: without the list they show what AniList said last
	const ids = await favouriteCharacters.ids(userId).catch(() => null);
	return ids
		? {
				...page,
				items: page.items.map((item) =>
					item.character ? { ...item, character: { ...item.character, favourite: withFavourite(item.character.favourite, ids.has(item.character.id)) } } : item,
				),
			}
		: page;
}

/** AniList only, signed in. Kept for a day, except "On my list": that one follows your list. */
export const entityRouter = trpc.router({
	studio: trpc.procedure.input(studioSchema).query(async ({ ctx, input, signal }) => {
		const { id, sort, onList, producer, cursor } = input;
		// onList: false and isMain: false mean "only not", so they are left out
		const variables = {
			id,
			sort: [ENTITY_SORT[sort]],
			onList: onList || undefined,
			isMain: producer ? undefined : true,
			page: cursor,
			perPage: ENTITY_PAGE_SIZE.media,
		};
		const { data } = await (onList ? request<{ Studio: unknown }>(STUDIO, variables, signal) : requestDaily<{ Studio: unknown }>(ctx.db, STUDIO, variables, signal));
		return toStudioPage(data.Studio, cursor, loadAppSettings());
	}),
	person: trpc.procedure.input(personSchema).query(async ({ ctx, input, signal }) => {
		const { data } = await requestDaily<{ Staff: unknown }>(ctx.db, PERSON, input, signal);
		return toPerson(data.Staff);
	}),
	credits: trpc.procedure.input(creditsSchema).query(async ({ ctx, input, signal }) => {
		const { id, tab, sort, onList, cursor } = input;
		if (sort === "favourites") {
			const variables = { id, page: cursor, perPage: ENTITY_PAGE_SIZE.credits };
			type Characters = { Staff: { characters?: object } | null };
			const { data, userId } = await (onList ? request<Characters>(FAVOURITE_CREDITS, variables, signal) : requestDaily<Characters>(ctx.db, FAVOURITE_CREDITS, variables, signal));
			return withFavourites(toFavouriteCreditPage(data.Staff?.characters, onList, cursor, loadAppSettings()), userId);
		}
		const variables = { id, sort: [ENTITY_SORT[sort]], onList: onList || undefined, page: cursor, perPage: ENTITY_PAGE_SIZE.credits };
		type Credits = { Staff: { characterMedia?: object; staffMedia?: object } | null };
		const query = tab === "voice" ? VOICE_CREDITS : STAFF_CREDITS;
		const { data, userId } = await (onList ? request<Credits>(query, variables, signal) : requestDaily<Credits>(ctx.db, query, variables, signal));
		if (tab === "staff") {
			return toCreditPage(data.Staff?.staffMedia, tab, cursor, loadAppSettings());
		}
		return withFavourites(toCreditPage(data.Staff?.characterMedia, tab, cursor, loadAppSettings()), userId);
	}),
	character: trpc.procedure.input(characterSchema).query(async ({ ctx, input, signal }) => {
		const { data } = await requestDaily<{ Character: unknown }>(ctx.db, CHARACTER, { id: input.id, page: input.cursor, perPage: ENTITY_PAGE_SIZE.media }, signal);
		return toCharacterPage(data.Character, input.cursor, loadAppSettings());
	}),
	characterFavourite: trpc.procedure.input(characterFavouriteSchema).query(async ({ input, signal }) => (await loadFavourite(input.id, signal)).favourite),
	setCharacterFavourite: trpc.procedure.input(setCharacterFavouriteSchema).mutation(async ({ input: { id, isFavourite } }) => {
		const { favourite, userId } = await loadFavourite(id);
		if (favourite.isFavourite !== isFavourite) {
			// AniList only toggles: sent without the check above, it could undo what was just asked for
			await request(TOGGLE_CHARACTER_FAVOURITE, { id });
		}
		favouriteCharacters.choose(userId, id, isFavourite);
		return withFavourite(favourite, isFavourite);
	}),
});

import { characterSchema, creditsSchema, personSchema, setCharacterFavouriteSchema, studioSchema } from "../../lib/schemas/entity";
import {
	CHARACTER,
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
	toFavouriteCreditPage,
	toPerson,
	toStudioPage,
	VOICE_CREDITS,
} from "../anilist/entity";
import { createFavouriteCharacters } from "../anilist/favourite-characters";
import { loadAppSettings } from "../settings";
import { t as trpc } from "../trpc";
import { request, requestDaily, viewer } from "./community";

const favouriteCharacters = createFavouriteCharacters({
	load: (userId) => loadFavouriteCharacters(async (query) => (await request<unknown>(query, { userId })).data),
	toggle: (id) => request(TOGGLE_CHARACTER_FAVOURITE, { id }),
});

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
			const { data } = await (onList ? request<Characters>(FAVOURITE_CREDITS, variables, signal) : requestDaily<Characters>(ctx.db, FAVOURITE_CREDITS, variables, signal));
			return toFavouriteCreditPage(data.Staff?.characters, onList, cursor, loadAppSettings());
		}
		const variables = { id, sort: [ENTITY_SORT[sort]], onList: onList || undefined, page: cursor, perPage: ENTITY_PAGE_SIZE.credits };
		type Credits = { Staff: { characterMedia?: object; staffMedia?: object } | null };
		const query = tab === "voice" ? VOICE_CREDITS : STAFF_CREDITS;
		const { data } = await (onList ? request<Credits>(query, variables, signal) : requestDaily<Credits>(ctx.db, query, variables, signal));
		return toCreditPage(tab === "voice" ? data.Staff?.characterMedia : data.Staff?.staffMedia, tab, cursor, loadAppSettings());
	}),
	character: trpc.procedure.input(characterSchema).query(async ({ ctx, input, signal }) => {
		const { data } = await requestDaily<{ Character: unknown }>(ctx.db, CHARACTER, { id: input.id, page: input.cursor, perPage: ENTITY_PAGE_SIZE.media }, signal);
		return toCharacterPage(data.Character, input.cursor, loadAppSettings());
	}),
	/** Which characters are your favourites now; the answers above say how it was when they were saved. */
	favouriteCharacters: trpc.procedure.query(() => favouriteCharacters.ids(viewer().userId)),
	setCharacterFavourite: trpc.procedure.input(setCharacterFavouriteSchema).mutation(({ input: { id, isFavourite } }) => favouriteCharacters.set(viewer().userId, id, isFavourite)),
});

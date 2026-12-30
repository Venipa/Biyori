import { expect, test } from "bun:test";
import { withFavourite } from "../../lib/schemas/entity";
import { createFavouriteCharacters } from "./favourite-characters";

const MINUTE = 60_000;

function setup(onAnilist: number[]) {
	const state = { onAnilist, time: 0, loads: 0, toggled: [] as number[] };
	const favourites = createFavouriteCharacters(
		{
			load: async () => {
				state.loads++;
				return new Set(state.onAnilist);
			},
			// the list on AniList lags: a toggle does not show in it here
			toggle: async (id) => state.toggled.push(id),
		},
		() => state.time,
	);
	return { state, favourites, ids: async (userId = 9) => [...(await favourites.ids(userId))].sort() };
}

test("the viewer's own change wins over a list that lags behind, then the list counts again", async () => {
	const { state, favourites, ids } = setup([1, 2]);
	await favourites.set(9, 3, true);
	await favourites.set(9, 1, false);
	expect(state.toggled).toEqual([3, 1]);
	expect(await ids()).toEqual([2, 3]);
	expect(await ids(8)).toEqual([1, 2]);
	// changed on the website meanwhile
	state.onAnilist = [1, 5];
	state.time = 11 * MINUTE;
	expect(await ids()).toEqual([1, 5]);
});

test("a change AniList already has is not sent: it only toggles, so that would undo it", async () => {
	const { state, favourites, ids } = setup([]);
	expect(await ids()).toEqual([]);
	// added on the website after the list was read
	state.onAnilist = [4];
	await favourites.set(9, 4, true);
	await favourites.set(9, 6, false);
	expect(state.toggled).toEqual([]);
	expect(await ids()).toEqual([4]);
});

test("the list is kept for a few minutes, a change reads it again", async () => {
	const { state, favourites, ids } = setup([]);
	await ids();
	state.time = 4 * MINUTE;
	await ids();
	expect(state.loads).toBe(1);
	await favourites.set(9, 1, true);
	expect(state.loads).toBe(2);
	state.time = 10 * MINUTE;
	await ids();
	expect(state.loads).toBe(3);
});

test("an outdated count is corrected with the state, a current one is left alone", () => {
	expect(withFavourite({ count: 10, isFavourite: false }, true)).toEqual({ count: 11, isFavourite: true });
	expect(withFavourite({ count: 11, isFavourite: true }, true)).toEqual({ count: 11, isFavourite: true });
	expect(withFavourite({ count: 11, isFavourite: true }, false)).toEqual({ count: 10, isFavourite: false });
});

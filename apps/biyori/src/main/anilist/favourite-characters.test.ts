import { expect, test } from "bun:test";
import { createFavouriteCharacters, withFavourite } from "./favourite-characters";

const MINUTE = 60_000;

test("the viewer's own change wins over a list that lags behind, then the list counts again", async () => {
	let time = 0;
	let onAnilist = [1, 2];
	const favourites = createFavouriteCharacters(
		async () => new Set(onAnilist),
		() => time,
	);
	const ids = async (fresh = false) => [...(await favourites.ids(9, fresh))].sort();
	expect(await ids()).toEqual([1, 2]);
	favourites.choose(9, 3, true);
	favourites.choose(9, 1, false);
	expect(await ids(true)).toEqual([2, 3]);
	expect([...(await favourites.ids(8))]).toEqual([1, 2]);
	// changed on the website meanwhile
	onAnilist = [1, 5];
	time = 11 * MINUTE;
	expect(await ids()).toEqual([1, 5]);
});

test("the list is kept for a few minutes, unless a fresh one is asked for", async () => {
	let time = 0;
	let loads = 0;
	const favourites = createFavouriteCharacters(
		async () => {
			loads++;
			return new Set();
		},
		() => time,
	);
	await favourites.ids(1);
	time = 4 * MINUTE;
	await favourites.ids(1);
	expect(loads).toBe(1);
	await favourites.ids(1, true);
	time = 10 * MINUTE;
	await favourites.ids(1);
	expect(loads).toBe(3);
});

test("an outdated count is corrected with the state, a current one is left alone", () => {
	expect(withFavourite({ count: 10, isFavourite: false }, true)).toEqual({ count: 11, isFavourite: true });
	expect(withFavourite({ count: 11, isFavourite: true }, true)).toEqual({ count: 11, isFavourite: true });
	expect(withFavourite({ count: 11, isFavourite: true }, false)).toEqual({ count: 10, isFavourite: false });
});

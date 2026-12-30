import { describe, expect, test } from "bun:test";
import { characterAge, mergeCharacterMedia, mergeCredits } from "../../lib/schemas/entity";
import { toCharacterPage, toCreditPage, toFavouriteCreditPage, toStudioPage } from "./entity";

const options = { titleLanguage: "Romaji", showAdult: false } as const;
const media = (id: number, extra: object = {}) => ({ id, type: "ANIME", title: { romaji: `T${id}` }, ...extra });
const person = (id: number, language = "Japanese") => ({ id, name: { full: `P${id}` }, languageV2: language });

describe("entity mapping", () => {
	test("hides adult titles, keeps the next page, and reads year and list status", () => {
		const raw = {
			id: 1,
			name: "Studio",
			media: {
				pageInfo: { hasNextPage: true },
				nodes: [media(1, { isAdult: true }), media(2, { genres: ["Hentai"] }), null, media(3, { startDate: { year: null }, mediaListEntry: { status: "PAUSED" } })],
			},
		};
		const page = toStudioPage(raw, 1, options);
		expect(page.items.map(({ id, year, status }) => ({ id, year, status }))).toEqual([{ id: 3, year: null, status: "On hold" }]);
		expect(page.hasNextPage).toBe(true);
		expect(toStudioPage(raw, 1, { ...options, showAdult: true }).items).toHaveLength(3);
	});

	test("one card per character and title; jobs on one title join across edges", () => {
		const voice = toCreditPage({ edges: [{ characterRole: "MAIN", characters: [person(7), null, person(8)], node: media(1) }] }, "voice", 1, options);
		expect(voice.items.map((item) => item.key)).toEqual(["1-7", "1-8"]);
		const staff = toCreditPage(
			{
				edges: [
					{ staffRole: "Director", node: media(1) },
					{ staffRole: "Storyboard", node: media(1) },
					{ staffRole: "Director", node: media(1) },
				],
			},
			"staff",
			1,
			options,
		);
		expect(mergeCredits(staff.items).map((item) => item.detail)).toEqual(["Director, Storyboard"]);
	});

	test("by favourites: one card per character on their most popular title, or the most popular one on the list", () => {
		const title = (id: number, popularity: number, status?: string) => media(id, { popularity, mediaListEntry: status ? { status } : null });
		const raw = {
			pageInfo: { hasNextPage: true },
			edges: [
				{
					role: "MAIN",
					node: { ...person(7), favourites: 90, isFavourite: true },
					media: [title(1, 5, "COMPLETED"), title(2, 50), null, media(3, { popularity: 99, isAdult: true }), title(4, 3, "PLANNING")],
				},
				{ role: "SUPPORTING", node: { ...person(8), favourites: null, isFavourite: null }, media: [title(2, 50)] },
			],
		};
		const cards = (onList: boolean) =>
			toFavouriteCreditPage(raw, onList, 1, options).items.map((item) => [item.media.id, item.character?.id, item.character?.favourite.count, item.moreTitles]);
		expect(cards(false)).toEqual([
			[2, 7, 90, 2],
			[2, 8, 0, 0],
		]);
		expect(cards(true)).toEqual([[1, 7, 90, 1]]);
	});

	test("a job with a comma is joined once, a job inside another's name is kept", () => {
		const jobs = ["Episode Director", "Storyboard (eps 1, 2)", "Director", "Storyboard (eps 1, 2)"];
		const staff = toCreditPage({ edges: jobs.map((staffRole) => ({ staffRole, node: media(1) })) }, "staff", 1, options);
		expect(mergeCredits(staff.items).map((item) => item.detail)).toEqual(["Episode Director, Storyboard (eps 1, 2), Director"]);
	});

	test("actors once each, Japanese first", () => {
		const edge = (id: number) => ({
			node: media(id),
			voiceActorRoles: [{ voiceActor: person(2, "English") }, { voiceActor: person(3) }],
		});
		const page = toCharacterPage({ id: 5, name: { full: "C" }, media: { edges: [edge(1), edge(1), edge(4)] } }, 1, options);
		const merged = mergeCharacterMedia(page.items);
		expect(merged.actors.map((actor) => actor.id)).toEqual([3, 2]);
		expect(merged.media.map((item) => item.id)).toEqual([1, 4]);
	});
});

test("an open age is the age the story starts at; ranges and notes stay as written", () => {
	expect(characterAge("17-")).toEqual({ value: "17", initial: true });
	for (const age of ["17", "17-18", "1000+", "12-17 (Naruto) 27- (Boruto)"]) {
		expect(characterAge(age)).toEqual({ value: age, initial: false });
	}
});

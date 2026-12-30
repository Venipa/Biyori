import { describe, expect, test } from "bun:test";
import { listStatusSchema } from "../../shared/list";
import {
	fromRatingTwenty,
	kitsuDocSchema,
	kitsuEntryAnimeId,
	kitsuEntryAttributes,
	kitsuListEntryRow,
	kitsuLocalDay,
	kitsuSeason,
	mapKitsuStatus,
	parseKitsuEntry,
	toKitsuAnime,
	toKitsuAnimeRow,
	toKitsuBook,
	toKitsuCard,
	toKitsuDate,
	toKitsuRelated,
	toKitsuStatus,
	toRatingTwenty,
} from "./map";

// recorded from GET /anime/1 (include=categories,mediaRelationships.destination), trimmed
const animeDoc = kitsuDocSchema.parse({
	data: {
		id: "1",
		type: "anime",
		attributes: {
			canonicalTitle: "Cowboy Bebop",
			titles: {
				en: "Cowboy Bebop",
				en_jp: "Cowboy Bebop",
				ja_jp: "カウボーイビバップ",
			},
			abbreviatedTitles: ["COWBOY BEBOP"],
			description: "In the year 2071...",
			synopsis: "In the year 2071...",
			averageRating: "82.28",
			userCount: 162668,
			popularityRank: 44,
			ratingRank: 211,
			startDate: "1998-04-03",
			endDate: "1999-04-24",
			nextRelease: null,
			ageRating: "R",
			subtype: "TV",
			status: "finished",
			posterImage: {
				large: "https://media.kitsu.app/anime/poster_images/1/large.jpg",
				medium: "https://media.kitsu.app/anime/poster_images/1/medium.jpg",
			},
			coverImage: {
				large: "https://media.kitsu.app/anime/1/cover_image/large-88da0208ac7fdd1a978de8b539008bd8.jpeg",
			},
			episodeCount: 26,
			episodeLength: 25,
			nsfw: false,
			youtubeVideoId: "qig4KOK2R2g",
		},
		relationships: {
			categories: {
				data: [
					{
						type: "categories",
						id: "150",
					},
					{
						type: "categories",
						id: "160",
					},
				],
			},
			mediaRelationships: {
				data: [
					{
						type: "mediaRelationships",
						id: "23427",
					},
					{
						type: "mediaRelationships",
						id: "23430",
					},
				],
			},
		},
	},
	included: [
		{
			id: "2",
			type: "anime",
			attributes: {
				canonicalTitle: "Cowboy Bebop: Knockin' on Heaven's Door",
				subtype: "movie",
				episodeCount: 1,
				posterImage: {
					large: "https://media.kitsu.app/anime/poster_images/2/large.jpg",
				},
			},
		},
		{
			id: "150",
			type: "categories",
			attributes: {
				title: "Action",
			},
		},
		{
			id: "160",
			type: "categories",
			attributes: {
				title: "Comedy",
			},
		},
		{
			id: "23427",
			type: "mediaRelationships",
			attributes: {
				role: "side_story",
			},
			relationships: {
				destination: {
					data: {
						type: "anime",
						id: "2",
					},
				},
			},
		},
		{
			id: "23430",
			type: "mediaRelationships",
			attributes: {
				role: "adaptation",
			},
			relationships: {
				destination: {
					data: {
						type: "manga",
						id: "414",
					},
				},
			},
		},
		{
			id: "414",
			type: "manga",
			attributes: {
				canonicalTitle: "Cowboy Bebop",
				subtype: "manga",
				posterImage: {
					large: "https://media.kitsu.app/manga/414/poster_image/large-88ed048b43a7a6c623926155af8e8578.jpeg",
				},
			},
		},
	],
});

// recorded from GET /library-entries?include=anime
const entry = kitsuDocSchema.parse({
	data: {
		id: "18344699",
		type: "libraryEntries",
		attributes: {
			status: "completed",
			progress: 37,
			reconsuming: false,
			reconsumeCount: 0,
			notes: null,
			private: false,
			ratingTwenty: null,
			startedAt: "2017-09-15T16:07:56.861Z",
			finishedAt: "2017-09-15T16:07:56.861Z",
			progressedAt: "2017-09-15T16:07:56.861Z",
			updatedAt: "2017-09-15T16:07:56.861Z",
		},
		relationships: {
			anime: {
				data: {
					type: "anime",
					id: "1376",
				},
			},
		},
	},
});

describe("kitsu status", () => {
	test("round-trips every local status", () => {
		for (const status of listStatusSchema.options) {
			expect(mapKitsuStatus(toKitsuStatus(status, false))).toBe(status);
		}
	});

	test("rewatching is current + reconsuming", () => {
		expect(toKitsuStatus("Completed", true)).toBe("current");
		const body = kitsuEntryAttributes({
			status: "Completed",
			rewatching: true,
			progress: 3,
			score: null,
			timesRewatched: 1,
			notes: "",
			dateStarted: null,
			dateCompleted: null,
		});
		expect(body).toEqual({ status: "current", progress: 3, reconsuming: true, reconsumeCount: 1, notes: "", ratingTwenty: null, startedAt: null, finishedAt: null });
	});
});

test("kitsu sends only edited fields", () => {
	expect(JSON.parse(JSON.stringify(kitsuEntryAttributes({ score: 85 })))).toEqual({ ratingTwenty: 17 });
	expect(JSON.parse(JSON.stringify(kitsuEntryAttributes({ dateCompleted: null })))).toEqual({ finishedAt: null });
});

describe("kitsu rating", () => {
	test("0-100 <-> ratingTwenty", () => {
		expect(toRatingTwenty(85)).toBe(17);
		expect(fromRatingTwenty(17)).toBe(85);
		expect(toRatingTwenty(7)).toBe(2);
		expect(toRatingTwenty(100)).toBe(20);
		expect(toRatingTwenty(null)).toBeNull();
		expect(toRatingTwenty(0)).toBeNull();
		expect(fromRatingTwenty(null)).toBeNull();
	});
});

describe("kitsu dates", () => {
	test("local day round-trips", () => {
		for (const day of ["2024-01-01", "2024-03-05", "2024-12-31"]) {
			expect(kitsuLocalDay(toKitsuDate(day))).toBe(day);
		}
		expect(toKitsuDate("2024-05-03")).toBe("2024-05-03T00:00:00.000Z");
		// a date Kitsu stored as UTC midnight is that day, whatever the local time zone
		expect(kitsuLocalDay("2024-05-03T00:00:00.000Z")).toBe("2024-05-03");
		expect(toKitsuDate(null)).toBeNull();
		expect(kitsuLocalDay(null)).toBeNull();
		expect(kitsuLocalDay("nope")).toBeNull();
	});

	test("season follows Kitsu's split", () => {
		expect(kitsuSeason("2024-12-01")).toEqual({ season: "WINTER", year: 2025 });
		expect(kitsuSeason("2025-02-28")).toEqual({ season: "WINTER", year: 2025 });
		expect(kitsuSeason("2025-03-01")).toEqual({ season: "SPRING", year: 2025 });
		expect(kitsuSeason("2025-09-01")).toEqual({ season: "FALL", year: 2025 });
		expect(kitsuSeason(null)).toBeNull();
	});
});

describe("kitsu anime", () => {
	const data = Array.isArray(animeDoc.data) ? animeDoc.data[0] : animeDoc.data;
	const anime = toKitsuAnime(data, animeDoc.included);

	test("row from a recorded /anime/1", () => {
		expect(toKitsuAnimeRow(anime, "English")).toMatchObject({
			id: 1,
			title: "Cowboy Bebop",
			type: "TV",
			episodes: 26,
			durationMinutes: 25,
			averageScore: 82,
			isAdult: 0,
			season: "Spring 1998",
			airingStatus: "Finished airing",
			genres: JSON.stringify(["Action", "Comedy"]),
			coverUrl: "https://media.kitsu.app/anime/poster_images/1/large.jpg",
			startDate: "1998-04-03",
		});
	});

	test("ids on other sites from side-loaded mappings", () => {
		const mapping = (id: string, externalSite: string, externalId: string) => ({ id, type: "mappings", attributes: { externalSite, externalId } });
		const resource = { id: "49537", type: "anime", relationships: { mappings: { data: ["1", "2", "3"].map((id) => ({ type: "mappings", id })) } } };
		const included = [mapping("1", "thetvdb", "76885"), mapping("2", "myanimelist/anime", "59675"), mapping("3", "anilist/anime", "180675")];
		expect(toKitsuAnimeRow(toKitsuAnime(resource, included), "Romaji")).toMatchObject({ malId: 59675, anilistId: 180675 });
		expect(toKitsuCard(toKitsuAnime(resource, [mapping("2", "myanimelist/anime", "")]))).toMatchObject({ malId: null, anilistId: null });
	});

	test("card and R18", () => {
		expect(toKitsuCard(anime)).toMatchObject({ season: "SPRING", seasonYear: 1998, trailerId: "qig4KOK2R2g", isAdult: false });
		expect(toKitsuCard({ ...anime, ageRating: "R18" }).isAdult).toBe(true);
	});

	test("related keeps anime and manga with mapped roles", () => {
		expect(toKitsuRelated(data, animeDoc.included, "Romaji")).toEqual([
			expect.objectContaining({ id: 2, mediaType: "ANIME", relationType: "SIDE_STORY", format: "Movie" }),
			expect.objectContaining({ id: 414, mediaType: "MANGA", relationType: "ADAPTATION" }),
		]);
	});
});

describe("kitsu library entry", () => {
	test("row from a recorded entry", () => {
		const resource = Array.isArray(entry.data) ? entry.data[0] : entry.data;
		expect(kitsuEntryAnimeId(resource)).toBe(1376);
		expect(kitsuListEntryRow(1376, resource.id, parseKitsuEntry(resource))).toMatchObject({
			animeId: 1376,
			status: "Completed",
			episodesWatched: 37,
			score: null,
			notes: "",
			rewatching: 0,
			private: 0,
			remoteEntryId: 18344699,
			lastUpdated: "2017-09-15T16:07:56.861Z",
		});
	});
});

describe("toKitsuBook", () => {
	test("maps a manga with its chapters, status and related anime", () => {
		const resource = {
			id: "7344",
			type: "manga",
			attributes: {
				canonicalTitle: "Ahiru no Sora",
				titles: { en_jp: "Ahiru no Sora" },
				subtype: "manga",
				status: "finished",
				chapterCount: 600,
				volumeCount: 50,
				startDate: "2004-01-05",
			},
			relationships: { mediaRelationships: { data: [{ type: "mediaRelationships", id: "1" }] } },
		};
		const included = [
			{ id: "1", type: "mediaRelationships", attributes: { role: "adaptation" }, relationships: { destination: { data: { type: "anime", id: "41399" } } } },
			{ id: "41399", type: "anime", attributes: { canonicalTitle: "Ahiru no Sora", titles: { en: "Sky Ducks", en_jp: "Ahiru no Sora" }, subtype: "TV", episodeCount: 50 } },
		];
		const book = toKitsuBook(resource, included, "Romaji");
		expect(book.row).toMatchObject({ id: 7344, title: "Ahiru no Sora", type: "Manga", airingStatus: "Finished", season: "2004" });
		expect(book.chapters).toBe(600);
		expect(book.related[0]).toMatchObject({ id: 41399, mediaType: "ANIME", relationType: "ADAPTATION", title: "Ahiru no Sora" });
		expect(toKitsuBook(resource, included, "English").related[0]?.title).toBe("Sky Ducks");
	});
});

import { describe, expect, test } from "bun:test";
import { listStatusSchema } from "../../shared/list";
import { malAnimeNodeSchema, malListEntryRow, malMangaNodeSchema, malPatchForm, mapMalStatus, toMalAnimeRow, toMalBook, toMalCard, toMalRelated, toMalStatus } from "./map";

describe("mal map", () => {
	test("status round-trips for every local status", () => {
		for (const status of listStatusSchema.options) {
			expect(mapMalStatus(toMalStatus(status))).toBe(status);
		}
	});

	test("list entry score moves to the 0-100 scale", () => {
		expect(malListEntryRow(1, { status: "watching", score: 8 }).score).toBe(80);
	});

	test("list entry row keeps full dates only and maps rewatch/score", () => {
		const row = malListEntryRow(7, {
			status: "completed",
			score: 0,
			num_episodes_watched: 12,
			is_rewatching: true,
			start_date: "2024-03",
			finish_date: "2024-04-02",
			comments: "ok",
			updated_at: "2024-04-02T10:00:00+00:00",
		});
		expect(row).toMatchObject({
			animeId: 7,
			status: "Completed",
			score: null,
			episodesWatched: 12,
			rewatching: 1,
			dateStarted: null,
			dateCompleted: "2024-04-02",
			notes: "ok",
			lastUpdated: "2024-04-02T10:00:00.000Z",
		});
	});
});

describe("mal anime node", () => {
	const node = malAnimeNodeSchema.parse({
		id: 52991,
		title: "Sousou no Frieren",
		main_picture: { medium: "m.jpg", large: "l.jpg" },
		alternative_titles: { synonyms: ["Frieren"], en: "Frieren: Beyond Journey's End", ja: "葬送のフリーレン" },
		mean: 9.31,
		rank: 1,
		popularity: 150,
		num_list_users: 900000,
		media_type: "tv",
		status: "finished_airing",
		genres: [{ name: "Adventure" }],
		num_episodes: 28,
		start_season: { year: 2023, season: "fall" },
		broadcast: { day_of_the_week: "friday", start_time: "23:00" },
		average_episode_duration: 1470,
		studios: [{ name: "Madhouse" }],
		nsfw: "white",
	});

	test("row normalizes score to 0-100 and keeps the broadcast slot", () => {
		expect(toMalAnimeRow(node, "English")).toMatchObject({
			id: 52991,
			title: "Frieren: Beyond Journey's End",
			type: "TV",
			averageScore: 93,
			durationMinutes: 25,
			season: "Fall 2023",
			airingStatus: "Finished airing",
			broadcast: "Friday 23:00 JST",
			nextAiringAt: null,
			bannerUrl: "",
			tags: "[]",
			coverUrl: "l.jpg",
		});
	});

	test("card uses the season enum shape", () => {
		expect(toMalCard(node)).toMatchObject({ season: "FALL", seasonYear: 2023, averageScore: 93, isAdult: false });
	});
});

describe("malPatchForm", () => {
	const patch = {
		status: "Completed" as const,
		rewatching: false,
		progress: 12,
		score: 85,
		timesRewatched: 0,
		notes: "",
		dateStarted: "2024-03-01",
		dateCompleted: null,
		remoteEntryId: null,
	};

	test("score goes 0-100 -> 0-10 and reads back on the app scale", () => {
		const form = malPatchForm(patch);
		expect(form.score).toBe("9");
		expect(malListEntryRow(1, { score: Number(form.score) }).score).toBe(90);
		expect(malPatchForm({ ...patch, score: null }).score).toBe("0");
		// a low score must not round to 0, which clears it on MAL
		expect(malPatchForm({ ...patch, score: 4 }).score).toBe("1");
	});

	test("sends only edited fields", () => {
		expect(malPatchForm({ score: 80 })).toEqual({ score: "8" });
		expect(malPatchForm({ notes: "" })).toEqual({ comments: "" });
	});

	test("sends dates only when set", () => {
		const form = malPatchForm(patch);
		expect(form.start_date).toBe("2024-03-01");
		expect(form).not.toHaveProperty("finish_date");
		expect(form.status).toBe("completed");
	});
});

test("related titles follow the title language, with the main title when MAL has no translation", () => {
	const node = malAnimeNodeSchema.parse({
		id: 60151,
		title: "Ao no Hako Season 2",
		related_anime: [
			{ node: { id: 57181, title: "Ao no Hako", alternative_titles: { synonyms: [], en: "Blue Box", ja: "アオのハコ" } }, relation_type: "prequel" },
			{ node: { id: 2, title: "Ao no Hako PV", alternative_titles: { synonyms: [], en: "", ja: "" } }, relation_type: "other" },
		],
	});
	const titles = (language: "English" | "Romaji" | "Native") => toMalRelated(node, language).map((item) => item.title);
	expect(titles("English")).toEqual(["Blue Box", "Ao no Hako PV"]);
	expect(titles("Native")).toEqual(["アオのハコ", "Ao no Hako PV"]);
	expect(titles("Romaji")).toEqual(["Ao no Hako", "Ao no Hako PV"]);
});

describe("toMalBook", () => {
	test("maps a light novel and lists related manga as books", () => {
		const node = malMangaNodeSchema.parse({
			id: 21479,
			title: "Sword Art Online",
			media_type: "light_novel",
			status: "currently_publishing",
			num_volumes: 28,
			start_date: "2009-04-10",
			related_anime: [{ node: { id: 3, title: "SAO II", media_type: "tv", num_episodes: 24 }, relation_type: "sequel" }],
			related_manga: [{ node: { id: 2, title: "SAO: Progressive", media_type: "light_novel", num_chapters: 8 }, relation_type: "side_story" }],
		});
		const book = toMalBook(node, "Romaji");
		expect(book.row).toMatchObject({ id: 21479, type: "Novel", airingStatus: "Publishing", season: "2009" });
		expect(book.volumes).toBe(28);
		expect(toMalRelated(node, "Romaji")).toMatchObject([
			{ id: 3, mediaType: "ANIME", format: "TV", episodes: 24, chapters: null },
			{ id: 2, mediaType: "MANGA", relationType: "SIDE_STORY", format: "Novel", chapters: 8 },
		]);
	});
});

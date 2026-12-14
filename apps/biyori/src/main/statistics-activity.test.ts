import { describe, expect, test } from "bun:test";
import { mergeByTitle, summarizeActivity, topRatedTitles } from "./statistics-core";

describe("merge across services", () => {
	test("rows sharing any title count once, the better row wins", () => {
		const rows = [
			{ keys: ["bleach", "ブリーチ"], watched: 100 },
			{ keys: ["deathnote"], watched: 37 },
			{ keys: ["", "ブリーチ"], watched: 366 },
			{ keys: ["bleachsennenkessenhen"], watched: 13 },
			{ keys: ["deathnote"], watched: 10 },
		];
		const merged = mergeByTitle(
			rows,
			(row) => row.keys,
			(candidate, current) => candidate.watched > current.watched,
		);
		expect(merged.map((row) => row.watched)).toEqual([366, 37, 13]);
	});
});

const now = Date.parse("2026-10-26T12:00:00Z");

describe("watch activity", () => {
	test("buckets UTC history stamps into rolling weeks, newest last", () => {
		const activity = summarizeActivity(
			[
				{ lastModified: "2026-10-26 10:00", episode: 3, durationMinutes: 24 },
				{ lastModified: "2026-10-20 13:00", episode: 4, durationMinutes: 24 },
				{ lastModified: "2026-10-18 09:00", episode: 5, durationMinutes: 24 },
				{ lastModified: "2025-01-01 09:00", episode: 1, durationMinutes: 24 },
				{ lastModified: "2026-10-26 11:00", episode: 0, durationMinutes: 24 },
			],
			now,
			4,
		);
		expect(activity.weeks.map((week) => week.count)).toEqual([0, 0, 1, 2]);
		expect(activity.weeks[3]?.ratio).toBe(1);
		expect(activity.lastSevenDays).toEqual({ episodes: 2, minutes: 48 });
	});

	test("counts episodes per local day over the same span, today last", () => {
		const local = (y: number, m: number, d: number, h: number) => {
			const date = new Date(y, m - 1, d, h);
			return `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)}`;
		};
		const at = new Date(2026, 9, 26, 20).getTime();
		const activity = summarizeActivity(
			[
				{ lastModified: local(2026, 10, 26, 9), episode: 1, durationMinutes: 24 },
				{ lastModified: local(2026, 10, 26, 10), episode: 2, durationMinutes: 24 },
				{ lastModified: local(2026, 10, 24, 23), episode: 3, durationMinutes: 24 },
				{ lastModified: local(2026, 1, 1, 9), episode: 1, durationMinutes: 24 },
			],
			at,
			1,
		);
		expect(activity.days).toHaveLength(7);
		expect(activity.days.at(-1)).toEqual({ date: "2026-10-26", count: 2, titles: [] });
		expect(activity.days.find((day) => day.date === "2026-10-24")?.count).toBe(1);
		expect(activity.days.reduce((sum, day) => sum + day.count, 0)).toBe(3);
	});

	test("lists what was watched per day, most episodes first", () => {
		const at = new Date(2026, 9, 26, 20).getTime();
		const stamp = new Date(2026, 9, 26, 9).toISOString().replace("T", " ").slice(0, 16);
		const activity = summarizeActivity(
			[
				{ lastModified: stamp, episode: 1, durationMinutes: 24, animeId: 7, title: "Bleach", coverUrl: "b" },
				{ lastModified: stamp, episode: 2, durationMinutes: 24, animeId: 7, title: "Bleach", coverUrl: "b" },
				{ lastModified: stamp, episode: 5, durationMinutes: 24, animeId: null, title: "Naruto", coverUrl: "" },
			],
			at,
			1,
		);
		expect(activity.days.at(-1)?.titles).toEqual([
			{ id: 7, title: "Bleach", coverUrl: "b", episodes: 2 },
			{ id: null, title: "Naruto", coverUrl: "", episodes: 1 },
		]);
	});

	test("empty history gives empty weeks", () => {
		const activity = summarizeActivity([], now, 2);
		expect(activity.weeks.map((week) => week.count)).toEqual([0, 0]);
		expect(activity.lastSevenDays).toEqual({ episodes: 0, minutes: 0 });
	});
});

describe("top rated", () => {
	test("drops unscored, sorts by score then title, limits", () => {
		const rows = [
			{ id: 1, title: "B", score: 9, coverUrl: "" },
			{ id: 2, title: "A", score: 9, coverUrl: "" },
			{ id: 3, title: "C", score: null, coverUrl: "" },
			{ id: 4, title: "D", score: 0, coverUrl: "" },
			{ id: 5, title: "E", score: 7, coverUrl: "" },
		];
		expect(topRatedTitles(rows, 2).map((row) => row.id)).toEqual([2, 1]);
	});
});

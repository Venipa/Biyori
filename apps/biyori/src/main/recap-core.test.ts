import { describe, expect, test } from "bun:test";
import { buildRecap, type RecapEntry, recapYears } from "./recap-core";

const entry = (id: number, dateCompleted: string, extra: Partial<RecapEntry> = {}): RecapEntry => ({
	id,
	title: `Title ${id}`,
	coverUrl: "",
	genres: ["Action"],
	studios: ["MAPPA"],
	episodes: 12,
	durationMinutes: 24,
	score: null,
	isAdult: false,
	dateCompleted,
	...extra,
});

describe("year recap", () => {
	test("counts only titles finished in that year", () => {
		const entries = [entry(1, "2025-12-31"), entry(2, "2026-01-01", { score: 80 }), entry(3, "2026-09-10", { score: 90, genres: ["Drama", "Action"] })];
		const recap = buildRecap(entries, 2026);
		expect(recap?.titles).toBe(2);
		expect(recap?.minutes).toBe(2 * 12 * 24);
		expect(recap?.meanScore).toBe(85);
		expect(recap?.genres).toEqual([
			{ label: "Action", count: 2 },
			{ label: "Drama", count: 1 },
		]);
		expect(recap?.topRated.map((title) => title.id)).toEqual([3, 2]);
		expect(recap?.months[0]).toBe(1);
		expect(recap?.months[8]).toBe(1);
		expect(recap?.monthsFrom).toBe("list");
		expect(recapYears(entries)).toEqual([2026, 2025]);
	});

	test("each card gets its own subject as backdrop, never twice", () => {
		const entries = [
			entry(1, "2026-03-01", { score: 95, genres: ["Drama"] }),
			entry(2, "2026-09-02", { score: 70, genres: ["Action"], episodes: 50 }),
			entry(3, "2026-09-03", { score: 80, genres: ["Action"], studios: ["Bones"] }),
			entry(4, "2026-09-04", { score: 60, genres: ["Action"] }),
		];
		const backdrops = buildRecap(entries, 2026)?.backdrops ?? {};
		expect(backdrops.summary?.id).toBe(1);
		// longest title
		expect(backdrops.time?.id).toBe(2);
		// best Action title still free
		expect(backdrops.genres?.id).toBe(3);
		const ids = Object.values(backdrops).map((title) => title?.id);
		expect(new Set(ids).size).toBe(ids.length);
	});

	test("adult titles count but never show artwork", () => {
		const entries = [entry(1, "2026-05-01", { score: 99, isAdult: true, coverUrl: "nsfw.jpg", episodes: 40 }), entry(2, "2026-05-02", { score: 50, coverUrl: "ok.jpg" })];
		const recap = buildRecap(entries, 2026);
		expect(recap?.titles).toBe(2);
		expect(recap?.topRated[0]).toMatchObject({ id: 1, coverUrl: "" });
		expect(recap?.longest).toMatchObject({ id: 1, coverUrl: "" });
		expect(recap?.posters.map((title) => title.id)).toEqual([2]);
		expect(Object.values(recap?.backdrops ?? {}).every((title) => title?.id === 2)).toBe(true);
	});

	test("a year without finished titles has no recap", () => {
		expect(buildRecap([entry(1, "2025-03-01")], 2026)).toBeNull();
	});

	test("cards without data are left out", () => {
		const recap = buildRecap([entry(1, "2026-02-02", { genres: [], studios: [], durationMinutes: 0 })], 2026);
		expect(recap?.cards).toEqual(["intro", "months", "summary"]);
	});

	test("history drives the month card only when it covers the year", () => {
		const watched = [new Date(2026, 4, 3, 12).getTime(), new Date(2026, 4, 4, 12).getTime(), new Date(2025, 11, 31, 12).getTime()];
		const covered = buildRecap([entry(1, "2026-09-01")], 2026, { coversYear: true, watchedAt: watched });
		expect(covered?.monthsFrom).toBe("history");
		expect(covered?.months[4]).toBe(2);
		expect(covered?.months[8]).toBe(0);
		const partial = buildRecap([entry(1, "2026-09-01")], 2026, { coversYear: false, watchedAt: watched });
		expect(partial?.months[8]).toBe(1);
	});
});

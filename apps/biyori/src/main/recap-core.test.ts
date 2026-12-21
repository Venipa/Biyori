import { describe, expect, test } from "bun:test";
import { buildRecap, type RecapEntry, recapCardInput, recapFileName, recapFileType, recapUnlocksAt, recapYears } from "./recap-core";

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
		expect(recapYears(entries, new Date(2026, 11, 31).getTime())).toEqual([2026, 2025]);
	});

	test("export: a locked year is refused, 4K is WebP, a typed extension wins", () => {
		const card = { year: 2020, kind: "intro", format: "story", quality: "4k" } as const;
		expect(recapCardInput.safeParse(card).success).toBe(true);
		expect(recapCardInput.safeParse({ ...card, year: new Date().getFullYear() + 1 }).success).toBe(false);
		expect(recapFileName(card)).toBe("biyori-recap-2020-intro-story-4k.webp");
		expect(recapFileName({ ...card, quality: "1080p" })).toBe("biyori-recap-2020-intro-story.png");
		expect(recapFileName({ ...card, kind: "cards", quality: "1080p" })).toBe("biyori-recap-2020-cards.png");
		expect(recapFileName({ ...card, kind: "manga" })).toBe("biyori-recap-2020-manga-4k.webp");
		expect(recapFileType(card, "C:/out/card.PNG")).toBe("png");
		expect(recapFileType(card, "C:/out/card")).toBe("webp");
	});

	test("the running year is hidden until July and locked until 22 December", () => {
		const entries = [entry(1, "2026-01-02"), entry(2, "2027-01-02")];
		expect(recapYears(entries, new Date(2027, 5, 30, 23, 59).getTime())).toEqual([2026]);
		expect(recapYears(entries, new Date(2027, 6, 1).getTime())).toEqual([2027, 2026]);
		expect(recapYears(entries, new Date(2026, 11, 31).getTime())).toEqual([2026]);
		expect(new Date(recapUnlocksAt(2027))).toEqual(new Date("2027-12-22T00:00:00"));
	});

	test("compares with the year before and picks the first and latest finish", () => {
		const entries = [entry(1, "2025-06-01", { score: 60 }), entry(2, "2026-01-02", { isAdult: true }), entry(3, "2026-12-01"), entry(4, "2026-02-03"), entry(5, "2026-05-05")];
		const recap = buildRecap(entries, 2026);
		expect(recap?.previous).toEqual({ titles: 1, episodes: 12, minutes: 288, meanScore: 60 });
		expect([recap?.bookends?.first.id, recap?.bookends?.last.id]).toEqual([4, 3]);
		// no tags: the fan title is built on the top genre
		expect(recap?.theme).toEqual({ name: "Action", count: 4, from: "genre" });
		const alone = buildRecap(entries, 2025);
		expect(alone?.previous).toBeNull();
		expect(alone?.cards).not.toContain("bookends");
	});

	test("stand-in banner: best rated title that has one, never an adult title", () => {
		const entries = [
			entry(1, "2026-03-01", { score: 95 }),
			entry(2, "2026-03-02", { score: 90, bannerUrl: "adult", isAdult: true }),
			entry(3, "2026-03-03", { score: 70, bannerUrl: "low" }),
			entry(4, "2026-03-04", { score: 80, bannerUrl: "best" }),
			entry(5, "2025-03-04", { score: 100, bannerUrl: "other year" }),
		];
		expect(buildRecap(entries, 2026)?.banner).toEqual({ id: 4, url: "best" });
		expect(buildRecap(entries.slice(0, 2), 2026)?.banner).toBeNull();
	});

	test("each card gets its own subject as backdrop, never twice", () => {
		const entries = [
			entry(1, "2026-03-01", { score: 95, genres: ["Drama"], bannerUrl: "wide.jpg" }),
			entry(2, "2026-09-02", { score: 70, genres: ["Action"], episodes: 50 }),
			entry(3, "2026-09-03", { score: 80, genres: ["Action"], studios: ["Bones"] }),
			entry(4, "2026-09-04", { score: 60, genres: ["Action"] }),
		];
		const backdrops = buildRecap(entries, 2026)?.backdrops ?? {};
		expect(backdrops.summary).toMatchObject({ id: 1, bannerUrl: "wide.jpg" });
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

	test("a finish date of only a year counts in the totals, not in the months", () => {
		const recap = buildRecap([entry(1, "2026"), entry(2, "2026-03")], 2026);
		expect(recap?.titles).toBe(2);
		expect(recap?.months).toEqual([0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
		expect(recapYears([{ dateCompleted: "2026" }], new Date(2026, 11, 31).getTime())).toEqual([2026]);
		expect(buildRecap([entry(1, "2026")], 2026)?.cards).not.toContain("months");
	});

	test("a genre known for few titles makes no genre card and no fan title", () => {
		const year = (known: number) => Array.from({ length: 40 }, (_, index) => entry(index + 1, "2026-02-02", { genres: index < known ? ["Comedy"] : [] }));
		const thin = buildRecap(year(3), 2026);
		expect(thin?.cards).not.toContain("genres");
		expect(thin?.cards).not.toContain("fanTitle");
		expect(buildRecap(year(4), 2026)?.theme).toEqual({ name: "Comedy", count: 4, from: "genre" });
		// two shows are too few for a title, even when they are the whole year
		expect(buildRecap([entry(1, "2026-02-02"), entry(2, "2026-03-03")], 2026)?.theme).toBeNull();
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

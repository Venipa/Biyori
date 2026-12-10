import { describe, expect, test } from "bun:test";
import { extendTitle } from "./extend-title";
import { rankParsed, rankTitles } from "./match";
import { redirectIfOutOfRange } from "./redirect";
import type { TitleCandidate, TitleParts } from "./types";

const s1: TitleCandidate = {
	id: 1,
	names: ["show"],
	episodes: 12,
	status: "Currently watching",
};
const s4: TitleCandidate = {
	id: 4,
	names: ["show season 4"],
	episodes: 13,
	status: "Plan to watch",
};

function top(parsed: TitleParts, candidates: TitleCandidate[]): number | undefined {
	return rankParsed(parsed, candidates)[0]?.candidate.id;
}

function topTitle(query: string, candidates: TitleCandidate[]): number | undefined {
	return rankTitles(query, candidates)[0]?.candidate.id;
}

function parts(title: string, season: number | null = null, year: number | null = null): TitleParts {
	return { title, season, year };
}

describe("extendTitle", () => {
	test("appends Season N when season is greater than 1", () => {
		expect(extendTitle(parts("Show", 4))).toBe("Show Season 4");
	});

	test("leaves season 1 titles unchanged", () => {
		expect(extendTitle(parts("Show", 1))).toBe("Show");
	});

	test("appends year", () => {
		expect(extendTitle(parts("Show", null, 2013))).toBe("Show (2013)");
	});
});

describe("rankParsed", () => {
	test("S4E8 matches season 4, not the watching season 1 entry", () => {
		expect(top(parts("Show", 4), [s1, s4])).toBe(4);
	});

	test("S1E8 still matches season 1", () => {
		expect(top(parts("Show"), [s1, s4])).toBe(1);
	});

	test("a title with no season still matches", () => {
		expect(topTitle("Show", [s1, s4])).toBe(1);
	});

	test("matches a title with a year suffix against the yearless list name", () => {
		const torch: TitleCandidate = {
			id: 30,
			names: ["black torch"],
			episodes: 12,
		};
		expect(top(parts("BLACK TORCH", 1, 2026), [s1, torch])).toBe(30);
		expect(topTitle("BLACK TORCH (2026)", [torch])).toBe(30);
	});

	test("does not match another series that only shares Season 4", () => {
		const slime: TitleCandidate = {
			id: 10,
			names: ["tensei shitara slime datta ken 4th season"],
			episodes: 12,
			status: "Currently watching",
		};
		const sao: TitleCandidate = {
			id: 20,
			names: ["sword art online season 4"],
			episodes: 12,
			status: "Plan to watch",
		};
		expect(top(parts("Tensei Shitara Slime Datta Ken", 4), [slime, sao])).toBe(10);
		expect(top(parts("Sword Art Online", 4), [slime, sao])).toBe(20);
		expect(topTitle("Tensei Shitara Slime Datta Ken 4th Season", [slime, sao])).toBe(10);
	});
});

describe("rankTitles", () => {
	test("returns close titles when auto-match is unique-ambiguous", () => {
		const ranked = rankTitles("show", [s1, s4]);
		expect(ranked.length).toBeGreaterThan(0);
		expect(ranked[0]?.candidate.id).toBe(1);
	});
});

describe("redirectIfOutOfRange", () => {
	const rules = [
		{
			fromId: 1,
			fromStart: 13,
			fromEnd: 24,
			toId: 2,
			toStart: 1,
		},
	];

	test("keeps S4E8 on the season match", () => {
		expect(redirectIfOutOfRange(s4, 8, rules)).toEqual({ id: 4, episode: 8 });
	});

	test("maps absolute episode 40 when it is past season 1", () => {
		expect(redirectIfOutOfRange(s1, 24, rules)).toEqual({ id: 2, episode: 12 });
	});

	test("does not redirect when episode count is unknown", () => {
		expect(redirectIfOutOfRange({ id: 1, episodes: 0 }, 40, rules)).toEqual({
			id: 1,
			episode: 40,
		});
	});

	test("maps a sequel match with absolute numbers via a dest-id rule", () => {
		const bang = [
			{
				fromId: 1,
				fromStart: 41,
				fromEnd: 50,
				toId: 2,
				toStart: 1,
			},
			{
				fromId: 2,
				fromStart: 41,
				fromEnd: 50,
				toId: 2,
				toStart: 1,
			},
		];
		expect(redirectIfOutOfRange({ id: 2, episodes: 10 }, 47, bang)).toEqual({ id: 2, episode: 7 });
		expect(redirectIfOutOfRange({ id: 1, episodes: 13 }, 47, bang)).toEqual({ id: 2, episode: 7 });
		expect(redirectIfOutOfRange({ id: 2, episodes: 10 }, 5, bang)).toEqual({ id: 2, episode: 5 });
	});
});

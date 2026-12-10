import { describe, expect, test } from "bun:test";
import { redirectIfOutOfRange } from "./redirect";
import type { TitleCandidate } from "./types";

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

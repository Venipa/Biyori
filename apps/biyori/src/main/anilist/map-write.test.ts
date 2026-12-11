import { describe, expect, test } from "bun:test";
import { toAnilistStatus, toFuzzyDateInput } from "./map";

describe("anilist write mapping", () => {
	test("null date clears every part", () => {
		expect(toFuzzyDateInput(null)).toEqual({ year: null, month: null, day: null });
		expect(toFuzzyDateInput("2024-03-05")).toEqual({ year: 2024, month: 3, day: 5 });
		expect(toFuzzyDateInput("garbage")).toBeUndefined();
	});

	test("rewatching wins over the list status", () => {
		expect(toAnilistStatus("Completed", true)).toBe("REPEATING");
		expect(toAnilistStatus("Plan to watch", false)).toBe("PLANNING");
	});
});

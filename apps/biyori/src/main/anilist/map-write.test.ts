import { describe, expect, test } from "bun:test";
import { anilistEntryFields, toAnilistStatus, toFuzzyDateInput } from "./map";

describe("anilist write mapping", () => {
	test("null date clears every part", () => {
		expect(toFuzzyDateInput(null)).toEqual({ year: null, month: null, day: null });
		expect(toFuzzyDateInput("2024-03-05")).toEqual({ year: 2024, month: 3, day: 5 });
		expect(toFuzzyDateInput("garbage")).toBeUndefined();
	});

	test("only edited fields are sent, and an untouched date is not cleared", () => {
		expect(JSON.parse(JSON.stringify(anilistEntryFields({ score: 80 })))).toEqual({ score: 80 });
		expect(JSON.parse(JSON.stringify(anilistEntryFields({ status: "Completed", rewatching: true, dateStarted: null })))).toEqual({
			status: "REPEATING",
			startedAt: { year: null, month: null, day: null },
		});
	});

	test("rewatching wins over the list status", () => {
		expect(toAnilistStatus("Completed", true)).toBe("REPEATING");
		expect(toAnilistStatus("Plan to watch", false)).toBe("PLANNING");
	});
});

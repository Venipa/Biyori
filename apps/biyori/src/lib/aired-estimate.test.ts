import { describe, expect, test } from "bun:test";
import { estimateLastAired } from "./aired-estimate";

const now = Date.parse("2026-12-13T12:00:00Z");

describe("estimateLastAired", () => {
	test("finished shows have every episode", () => {
		expect(estimateLastAired({ airingStatus: "Finished airing", episodes: 293, startDate: "2017-04-05", nextAiringAt: "2026-12-19T00:00:00Z", now })).toBe(293);
	});
	test("airing with a next release counts the weeks up to it", () => {
		// started 2026-10-03, ep 11 out 2026-12-12, ep 12 due 2026-12-19
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 24, startDate: "2026-10-03", nextAiringAt: "2026-12-19T00:00:00Z", now })).toBe(11);
	});
	test("airing without a next release counts weeks since the start, capped at the total", () => {
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 0, startDate: "2026-10-03", nextAiringAt: null, now })).toBe(11);
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 4, startDate: "2026-10-03", nextAiringAt: null, now })).toBe(4);
	});
	test("not yet aired or no start date", () => {
		expect(estimateLastAired({ airingStatus: "Not yet released", episodes: 12, startDate: "2027-01-10", nextAiringAt: null, now })).toBe(0);
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 12, startDate: null, nextAiringAt: null, now })).toBe(0);
	});
});

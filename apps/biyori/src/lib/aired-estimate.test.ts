import { describe, expect, test } from "bun:test";
import { estimateLastAired, nextBroadcastAt } from "./aired-estimate";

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

describe("nextBroadcastAt", () => {
	// 2026-12-13 12:00 UTC is Sunday 21:00 JST
	test("later this week in JST, returned in UTC", () => {
		expect(nextBroadcastAt("Saturday 23:00 JST", now)).toBe("2026-12-19T14:00:00.000Z");
		expect(nextBroadcastAt("Sunday 23:30 JST", now)).toBe("2026-12-13T14:30:00.000Z");
	});
	test("a slot already passed today moves a week on; no time means midnight JST", () => {
		expect(nextBroadcastAt("Sunday 20:00 JST", now)).toBe("2026-12-20T11:00:00.000Z");
		expect(nextBroadcastAt("Monday", now)).toBe("2026-12-13T15:00:00.000Z");
	});
	test("unknown slots give null", () => {
		expect(nextBroadcastAt(null, now)).toBeNull();
		expect(nextBroadcastAt("Other", now)).toBeNull();
	});
});

import { describe, expect, test } from "bun:test";
import { estimateLastAired, nextBroadcastAt } from "./aired-estimate";

const now = Date.parse("2026-12-13T12:00:00Z");

describe("estimateLastAired", () => {
	test("finished shows have every episode", () => {
		expect(estimateLastAired({ airingStatus: "Finished airing", episodes: 293, startDate: "2017-04-05", endDate: null, nextAiringAt: "2026-12-19T00:00:00Z", now })).toBe(293);
	});
	test("airing with a next release counts the weeks up to it", () => {
		// started 2026-10-03, ep 11 out 2026-12-12, ep 12 due 2026-12-19
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 24, startDate: "2026-10-03", endDate: null, nextAiringAt: "2026-12-19T00:00:00Z", now })).toBe(11);
	});
	test("airing without a next release counts weeks since the start, capped at the total", () => {
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 0, startDate: "2026-10-03", endDate: null, nextAiringAt: null, now })).toBe(11);
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 4, startDate: "2026-10-03", endDate: null, nextAiringAt: null, now })).toBe(4);
	});
	test("a break: the final episode is still to come while a release is due", () => {
		// 12 episodes from 2026-10-04 with one week off: 12 slots have gone by, episode 12 is due 2026-12-26
		const show = { airingStatus: "Currently airing", episodes: 12, startDate: "2026-10-04", endDate: "2026-12-27" };
		expect(estimateLastAired({ ...show, nextAiringAt: "2026-12-26T15:30:00Z", now: Date.parse("2026-12-26T14:30:00Z") })).toBe(11);
		expect(estimateLastAired({ ...show, nextAiringAt: null, now: Date.parse("2026-12-26T16:00:00Z") })).toBe(12);
	});
	test("the end date passed: every episode, even when the weeks since the start fall short", () => {
		const show = { airingStatus: "Currently airing", episodes: 12, startDate: "2026-10-11", nextAiringAt: null, now: Date.parse("2026-12-26T16:00:00Z") };
		expect(estimateLastAired({ ...show, endDate: "2026-12-27" })).toBe(12);
		// only the month is known, so it says nothing about today
		expect(estimateLastAired({ ...show, endDate: "2026-12" })).toBe(11);
	});
	test("not yet aired or no start date", () => {
		expect(estimateLastAired({ airingStatus: "Not yet released", episodes: 12, startDate: "2027-01-10", endDate: null, nextAiringAt: null, now })).toBe(0);
		expect(estimateLastAired({ airingStatus: "Currently airing", episodes: 12, startDate: null, endDate: null, nextAiringAt: null, now })).toBe(0);
	});
});

describe("nextBroadcastAt", () => {
	// 2026-12-13 12:00 UTC is Sunday 21:00 JST
	test("later this week in JST, returned in UTC", () => {
		expect(nextBroadcastAt("Saturday 23:00 JST", null, now)).toBe("2026-12-19T14:00:00.000Z");
		expect(nextBroadcastAt("Sunday 23:30 JST", null, now)).toBe("2026-12-13T14:30:00.000Z");
	});
	test("a slot already passed today moves a week on; no time means midnight JST", () => {
		expect(nextBroadcastAt("Sunday 20:00 JST", null, now)).toBe("2026-12-20T11:00:00.000Z");
		expect(nextBroadcastAt("Monday", null, now)).toBe("2026-12-13T15:00:00.000Z");
	});
	test("no slot after the final episode", () => {
		expect(nextBroadcastAt("Sunday 00:30 JST", "2026-12-27", Date.parse("2026-12-26T14:30:00Z"))).toBe("2026-12-26T15:30:00.000Z");
		expect(nextBroadcastAt("Sunday 00:30 JST", "2026-12-27", Date.parse("2026-12-26T16:00:00Z"))).toBeNull();
		expect(nextBroadcastAt("Sunday 00:30 JST", "2026-12", Date.parse("2026-12-26T16:00:00Z"))).toBe("2027-01-02T15:30:00.000Z");
	});
	test("unknown slots give null", () => {
		expect(nextBroadcastAt(null, null, now)).toBeNull();
		expect(nextBroadcastAt("Other", null, now)).toBeNull();
	});
});

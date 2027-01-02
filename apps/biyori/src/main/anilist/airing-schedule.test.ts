import { expect, test } from "bun:test";
import { canAirBetween, toAiringEpisodes } from "./airing-schedule";

const from = new Date("2026-12-28T00:00:00Z");
const to = new Date("2027-01-04T00:00:00Z");
const show = { airingStatus: "Currently airing", startDate: null, endDate: null };

test("asks only about shows whose dates allow an episode in the range", () => {
	expect(canAirBetween(show, from, to)).toBe(true);
	expect(canAirBetween({ ...show, airingStatus: "Finished airing" }, from, to)).toBe(false);
	expect(canAirBetween({ ...show, airingStatus: "Finished airing", endDate: "2026-12-29" }, from, to)).toBe(true);
	expect(canAirBetween({ ...show, airingStatus: "Finished airing", endDate: "2026-12-20" }, from, to)).toBe(false);
	expect(canAirBetween({ ...show, airingStatus: "Not yet released", startDate: "2027-01-03" }, from, to)).toBe(true);
	expect(canAirBetween({ ...show, airingStatus: "Not yet released", startDate: "2027-02-01" }, from, to)).toBe(false);
});

test("a partial date rules a show out only when the whole month or year is outside", () => {
	expect(canAirBetween({ ...show, startDate: "2027" }, from, to)).toBe(true);
	expect(canAirBetween({ ...show, startDate: "2027-02" }, from, to)).toBe(false);
	expect(canAirBetween({ ...show, endDate: "2026-12" }, from, to)).toBe(true);
	expect(canAirBetween({ ...show, endDate: "2025" }, from, to)).toBe(false);
});

test("joins the pages and skips empty ones", () => {
	const row = (episode: number) => ({ mediaId: 1, episode, airingAt: 1_799_151_900 });
	expect(toAiringEpisodes({ p1: { airingSchedules: [row(1), null] }, p2: { airingSchedules: [row(2)] }, p3: null, p4: null, p5: { airingSchedules: null }, p6: null })).toEqual([
		{ animeId: 1, episode: 1, airsAt: "2027-01-05T12:25:00.000Z" },
		{ animeId: 1, episode: 2, airsAt: "2027-01-05T12:25:00.000Z" },
	]);
});

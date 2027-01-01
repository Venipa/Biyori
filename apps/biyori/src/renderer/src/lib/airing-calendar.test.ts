import { describe, expect, test } from "bun:test";
import { airingBlocks, type CalendarShow, dayKey, episodeRange, episodesByDay, monthDays, nextEpisodes, plannerCells, shiftPeriod, weekStart } from "./airing-calendar";

const now = new Date(2027, 0, 1, 16, 30).getTime();
const show = (id: number, patch: Partial<CalendarShow> = {}): CalendarShow => ({
	id,
	title: `Show ${id}`,
	status: "Currently watching",
	episodes: 12,
	episodesWatched: 9,
	lastAiredEpisode: 10,
	...patch,
});
const airs = (animeId: number, episode: number, at: Date) => ({ animeId, episode, airsAt: at.toISOString() });

describe("weeks and months", () => {
	test("a week starts on the chosen day, also when today is that day", () => {
		const sunday = new Date(2027, 0, 3, 23);
		expect(dayKey(weekStart(sunday, "monday"))).toBe("2026-12-28");
		expect(dayKey(weekStart(sunday, "sunday"))).toBe("2027-01-03");
		expect(dayKey(weekStart(new Date(2027, 0, 4), "monday"))).toBe("2027-01-04");
		expect(dayKey(weekStart(new Date(2027, 0, 2), "sunday"))).toBe("2026-12-27");
	});

	test("a month is whole weeks with every day of it once", () => {
		const january = monthDays(new Date(2027, 0, 15), "monday").map(dayKey);
		expect([january[0], january.at(-1), january.length]).toEqual(["2026-12-28", "2027-01-31", 35]);
		// starts on a Monday and has 28 days: no extra week on either side
		expect(monthDays(new Date(2027, 1, 1), "monday")).toHaveLength(28);
		expect(monthDays(new Date(2027, 1, 1), "sunday").map(dayKey)[0]).toBe("2027-01-31");
		expect(new Set(monthDays(new Date(2027, 4, 1), "monday").map(dayKey)).size).toBe(42);
	});

	test("a month step from the 31st does not skip a short month", () => {
		expect(dayKey(shiftPeriod(new Date(2027, 0, 31), "month", 1))).toBe("2027-02-01");
	});
});

test("blocks cover the range without gaps, and two weeks next to each other share one", () => {
	const week = (day: number) => airingBlocks(new Date(2027, 0, day), new Date(2027, 0, day + 7)).map((block) => block.from.getTime());
	const blocks = airingBlocks(new Date(2026, 11, 28), new Date(2027, 1, 1));
	expect(blocks[0].from <= new Date(2026, 11, 28) && (blocks.at(-1)?.to ?? 0) >= new Date(2027, 1, 1)).toBe(true);
	expect(blocks.slice(1).every((block, index) => block.from.getTime() === blocks[index].to.getTime())).toBe(true);
	expect([...week(4), ...week(11), ...week(18), ...week(25)].length).toBeLessThan(8);
	expect(new Set([...week(4), ...week(11), ...week(18), ...week(25)]).size).toBeLessThanOrEqual(2);
});

describe("episodesByDay", () => {
	test("sorts a day by air time and tells watched, library, missing and upcoming apart", () => {
		const shows = [show(1, { libraryEpisodes: [10] }), show(2), show(3, { status: "Completed", episodesWatched: 12 })];
		const day = episodesByDay(
			[
				airs(2, 11, new Date(2027, 0, 1, 20)),
				airs(1, 10, new Date(2027, 0, 1, 14)),
				airs(2, 10, new Date(2027, 0, 1, 12)),
				airs(1, 9, new Date(2027, 0, 1, 10)),
				airs(3, 5, new Date(2027, 0, 1, 9)),
			],
			shows,
			now,
		).get("2027-01-01");
		expect(day?.map((item) => `${item.show.id}/${item.episode} ${item.state}`)).toEqual(["3/5 watched", "1/9 watched", "2/10 missing", "1/10 library", "2/11 upcoming"]);
	});

	test("marks the first and the last episode; without a known count there is no finale", () => {
		const marks = (episodes: number, episode: number) => episodesByDay([airs(1, episode, new Date(now))], [show(1, { episodes })], now).get("2027-01-01")?.[0].mark;
		expect([marks(12, 1), marks(12, 12), marks(0, 12), marks(1, 1)]).toEqual(["premiere", "finale", null, "premiere"]);
	});

	test("episodes released together are one entry; a watched part stays apart", () => {
		const at = new Date(2027, 0, 1, 11);
		const rows = (patch: Partial<CalendarShow>) =>
			episodesByDay(
				[3, 1, 2, 4].map((episode) => airs(1, episode, at)),
				[show(1, { episodes: 4, libraryEpisodes: [1, 2, 3, 4], ...patch })],
				now,
			)
				.get("2027-01-01")
				?.map((item) => `${episodeRange(item)} ${item.state} ${item.mark}`);
		expect(rows({ episodesWatched: 0 })).toEqual(["1–4 library premiere"]);
		expect(rows({ episodesWatched: 2 })).toEqual(["1–2 watched premiere", "3–4 library finale"]);
	});

	test("dropped titles never show; the filters split watching from planned", () => {
		const shows = [show(1), show(2, { status: "Plan to watch" }), show(3, { status: "Dropped" }), show(4, { status: "On hold" })];
		const airing = shows.map((item) => airs(item.id, 11, new Date(2027, 0, 2, 12)));
		const ids = (filter: "all" | "watching" | "planned") => (episodesByDay(airing, shows, now, filter).get("2027-01-02") ?? []).map((item) => item.show.id);
		expect([ids("all"), ids("watching"), ids("planned")]).toEqual([[1, 2, 4], [1], [2]]);
	});

	test("without the schedule the next episode of each title stands in", () => {
		expect(nextEpisodes([show(1, { nextAiringAt: "2027-01-08T12:00:00.000Z" }), show(2)])).toEqual([{ animeId: 1, episode: 11, airsAt: "2027-01-08T12:00:00.000Z" }]);
	});
});

test("any day can get the tall column; the other six keep their order", () => {
	const order = (tallDay: number) =>
		plannerCells(tallDay)
			.map((cell, index) => ({ ...cell, day: index + 1 }))
			.filter((cell) => cell.day !== tallDay)
			.toSorted((a, b) => Number(a.gridRow) - Number(b.gridRow) || a.gridColumn - b.gridColumn)
			.map((cell) => cell.day);
	expect(order(7)).toEqual([1, 2, 3, 4, 5, 6]);
	expect(order(4)).toEqual([1, 2, 3, 5, 6, 7]);
	expect(plannerCells(4)[3]).toEqual({ gridColumn: 4, gridRow: "1 / span 2" });
});

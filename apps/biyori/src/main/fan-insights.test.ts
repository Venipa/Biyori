import { describe, expect, test } from "bun:test";
import { buildFanInsights, type FanEntry } from "./fan-insights";

const entry = (id: number, extra: Partial<FanEntry> = {}): FanEntry => ({
	id,
	title: `Show ${id}`,
	status: "Completed",
	score: null,
	averageScore: 0,
	popularity: 0,
	genres: [],
	tags: [],
	startDate: null,
	endDate: null,
	dateCompleted: "2026-03-01",
	timesRewatched: 0,
	episodes: 12,
	durationMinutes: 24,
	...extra,
});

describe("fan insights", () => {
	test("taste: mean gap to the crowd and the hottest takes both ways", () => {
		const entries = [80, 70, 60, 90, 50].map((you, index) => entry(index + 1, { score: you, averageScore: 70 }));
		const taste = buildFanInsights(entries, []).taste;
		expect(taste?.mean).toBe(0);
		expect(taste?.love[0]).toMatchObject({ id: 4, you: 90 });
		expect(taste?.hate[0]).toMatchObject({ id: 5, you: 50 });
		expect(taste?.love[0]?.canOpen).toBe(true);
		const foreign = entries.map((item) => ({ ...item, canOpen: false }));
		expect(buildFanInsights(foreign, []).taste?.love[0]?.canOpen).toBe(false);
		expect(buildFanInsights(entries.slice(0, 4), []).taste).toBeNull();
	});

	test("rhythm: local hours, longest streak and biggest day", () => {
		const day = (date: string, hour: number) => new Date(`${date}T${String(hour).padStart(2, "0")}:30:00`).getTime();
		const watches = [
			...Array.from({ length: 15 }, () => day("2026-05-03", 23)),
			day("2026-05-04", 23),
			day("2026-05-05", 1),
			day("2026-05-07", 20),
			day("2026-05-08", 20),
			day("2026-05-09", 20),
		];
		const rhythm = buildFanInsights([], watches).rhythm;
		expect(rhythm?.peakHour).toBe(23);
		expect(rhythm?.streakDays).toBe(3);
		expect(rhythm?.biggestDay).toEqual({ date: "2026-05-03", episodes: 15 });
		expect(buildFanInsights([], watches, 2025).rhythm).toBeNull();
	});

	test("discovery: finished within 45 days of the finale is a simulcast; partial dates work", () => {
		const entries = [
			entry(1, { endDate: "2026-02-20", dateCompleted: "2026-02-21", startDate: "2026-01-05", popularity: 900 }),
			entry(2, { endDate: "2025-12", dateCompleted: "2026-01-10", startDate: "2025-10-01", popularity: 50 }),
			entry(3, { endDate: "2010-06-30", dateCompleted: "2026-04-01", startDate: "2010-04-01", popularity: 4000 }),
		];
		const discovery = buildFanInsights(entries, []).discovery;
		expect(discovery).toMatchObject({ simulcast: 2, dated: 3, simulcastShare: 67, obscure: { id: 2 } });
		expect(discovery?.eras).toEqual([
			{ from: 2010, count: 1 },
			{ from: 2015, count: 0 },
			{ from: 2020, count: 0 },
			{ from: 2025, count: 2 },
		]);
	});

	test("habits are all-time only; themes skip generic tags", () => {
		const entries = [
			entry(1, { status: "Plan to watch", episodes: 0, durationMinutes: 0 }),
			entry(2, { timesRewatched: 3, tags: ["Male Protagonist", "Magic", "Time Skip"] }),
			entry(3, { tags: ["Magic", "Isekai"] }),
		];
		const all = buildFanInsights(entries, []);
		expect(all.habits).toMatchObject({ backlogTitles: 1, backlogHours: 5, rewatched: [{ id: 2, times: 3 }] });
		expect(all.themes?.tags[0]).toEqual({ name: "Magic", count: 2 });
		expect(all.themes?.tags.some((tag) => tag.name === "Male Protagonist")).toBe(false);
		expect(buildFanInsights(entries, [], 2026).habits).toBeNull();
	});
});

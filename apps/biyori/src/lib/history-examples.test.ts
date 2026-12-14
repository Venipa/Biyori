import { describe, expect, test } from "bun:test";
import { type ExampleSource, exampleHistoryRows } from "./history-examples";

const now = Date.UTC(2026, 11, 14, 12);
const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
const entry = (id: number, lastUpdated: string | null, episodesWatched = 3): ExampleSource => ({
	id,
	title: `Show ${id}`,
	coverUrl: null,
	status: "Currently watching",
	episodesWatched,
	lastUpdated,
});

describe("history empty-state examples", () => {
	test("uses the four most recently updated titles, newest first in time", () => {
		const rows = exampleHistoryRows([entry(1, at(1)), entry(2, at(5)), entry(3, null), entry(4, at(4)), entry(5, at(3))], now);
		expect(rows.map((row) => row.animeId)).toEqual([2, 4, 5, 1]);
		expect(rows.map((row) => row.time)).toEqual([...rows.map((row) => row.time)].sort((a, b) => b - a));
	});

	test("one of each kind of change, never an episode 0", () => {
		const rows = exampleHistoryRows([entry(1, at(4), 0), entry(2, at(3)), entry(3, at(2)), entry(4, at(1), 1)], now);
		expect(rows[0]?.episodes).toEqual({ from: 1, to: 1, count: 1 });
		expect(rows[1]?.changes.status).toBe("Currently watching");
		expect(rows[2]?.changes.score).toBe(8);
		expect(rows[3]?.episodes).toEqual({ from: 1, to: 2, count: 2 });
		// a run's count always matches its range
		for (const row of rows) {
			if (row.episodes) {
				expect(row.episodes.to - row.episodes.from + 1).toBe(row.episodes.count);
			}
		}
	});

	test("an unknown status falls back to an episode change", () => {
		const rows = exampleHistoryRows([entry(1, at(2)), { ...entry(2, at(1)), status: "Paused (custom)" }], now);
		expect(rows[1]?.changes.status).toBeUndefined();
		expect(rows[1]?.episodes?.to).toBe(3);
	});

	test("always two today and two yesterday, even just after midnight", () => {
		const day = (time: number) => new Date(time).toDateString();
		for (const at of [new Date(2026, 11, 14, 0, 5).getTime(), new Date(2026, 11, 14, 23, 50).getTime()]) {
			const rows = exampleHistoryRows([entry(1, null), entry(2, null), entry(3, null), entry(4, null)], at);
			const yesterday = new Date(2026, 11, 13).toDateString();
			expect(rows.map((row) => day(row.time))).toEqual([day(at), day(at), yesterday, yesterday]);
			expect(rows.every((row) => row.time <= at)).toBe(true);
		}
	});

	test("an empty list gives no examples", () => {
		expect(exampleHistoryRows([], now)).toEqual([]);
	});
});

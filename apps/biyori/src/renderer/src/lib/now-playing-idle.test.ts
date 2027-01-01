import { describe, expect, test } from "bun:test";
import { addDays, startOfDay } from "date-fns";
import { buildAiringSoon, buildContinueWatching, buildUpcoming, CONTINUE_STALE_MS, CONTINUE_WATCHING_LIMIT, formatCountdown, SEVEN_DAYS_MS } from "./now-playing-idle";

const now = Date.parse("2026-09-25T12:00:00.000Z");

const listed = {
	id: 1,
	title: "Show",
	status: "Currently watching",
	episodes: 12,
	episodesWatched: 3,
	lastAiredEpisode: 4,
	libraryEpisodes: [1, 2, 3, 4],
	episodeSeenAt: { "1": new Date(now - 1000).toISOString(), "4": new Date(now - 1000).toISOString() },
	lastUpdated: new Date(now - 1000).toISOString(),
	coverUrl: "",
	type: "TV",
};

describe("buildContinueWatching", () => {
	test("keeps the next episode only when the file is on disk", () => {
		const played = [{ animeId: 1, episode: 3, playedAt: new Date(now - 1000).toISOString() }];
		expect(buildContinueWatching(played, [listed], now).recent.map((item) => item.nextEpisode)).toEqual([4]);
		expect(buildContinueWatching(played, [{ ...listed, episodesWatched: 4 }], now)).toEqual({ recent: [], earlier: [], older: [] });
	});

	test("sorts history, then newest aired, then soonest upcoming", () => {
		const older = { ...listed, id: 2, title: "Older", endDate: "2020-01-01" };
		const newer = { ...listed, id: 3, title: "Newer", endDate: "2026-09-20" };
		const upcoming = {
			...listed,
			id: 4,
			title: "Soon",
			episodesWatched: 0,
			lastAiredEpisode: 0,
			nextAiringAt: new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString(),
			libraryEpisodes: [1],
		};
		const dropped = { ...listed, id: 5, title: "Dropped", status: "Dropped" };
		const items = buildContinueWatching([{ animeId: 2, episode: 3, playedAt: new Date(now - 1000).toISOString() }], [upcoming, newer, older, dropped], now);
		expect(items.recent.map((item) => item.animeId)).toEqual([2]);
		expect(items.earlier.map((item) => item.animeId)).toEqual([3, 4]);
		expect(items.older).toEqual([]);
	});

	test("keeps the newest aired title when the rail is full", () => {
		const older = Array.from({ length: CONTINUE_WATCHING_LIMIT }, (_, index) => ({
			...listed,
			id: 100 + index,
			title: `Old ${index}`,
			endDate: "2010-01-01",
		}));
		const items = buildContinueWatching([], [...older, { ...listed, endDate: "2026-09-20" }], now);
		expect(items.recent).toEqual([]);
		expect(items.older).toEqual([]);
		expect(items.earlier[0]?.animeId).toBe(listed.id);
	});

	test("hides Plan to watch titles unless enabled", () => {
		const planned = { ...listed, status: "Plan to watch" };
		expect(buildContinueWatching([], [planned], now, CONTINUE_STALE_MS, false).earlier).toEqual([]);
		expect(buildContinueWatching([], [planned], now, CONTINUE_STALE_MS, true).earlier.map((item) => item.animeId)).toEqual([listed.id]);
	});

	test("keeps a recent episode update in continue watching", () => {
		const recent = new Date(now - 1000).toISOString();
		const indexedLongAgo = { ...listed, id: 8, episodeSeenAt: { "4": new Date(now - CONTINUE_STALE_MS - 1000).toISOString() } };
		const scoreOnly = { ...listed, id: 9, title: "Stale", lastUpdated: recent };
		const groups = buildContinueWatching([{ animeId: 1, episode: 3, playedAt: recent }], [indexedLongAgo, scoreOnly, listed], now);
		expect(groups.recent.map((item) => item.animeId)).toEqual([1]);
		expect(groups.earlier.map((item) => item.animeId)).toEqual([9]);
		expect(groups.older.map((item) => item.animeId)).toEqual([8]);
	});

	test("moves a title left long ago into older, also when its next file was just replaced", () => {
		const played = [{ animeId: 1, episode: 3, playedAt: new Date(now - CONTINUE_STALE_MS - 1000).toISOString() }];
		const groups = buildContinueWatching(played, [{ ...listed, endDate: "2020-01-01" }], now);
		expect(groups.recent).toEqual([]);
		expect(groups.earlier).toEqual([]);
		expect(groups.older.map((item) => item.animeId)).toEqual([1]);
	});

	test("keeps a title left long ago in continue watching when its next episode is new", () => {
		const played = [{ animeId: 1, episode: 3, playedAt: new Date(now - CONTINUE_STALE_MS - 1000).toISOString() }];
		const nextAiringAt = new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString();
		const shown = (row: Partial<typeof listed> & { nextAiringAt?: string; endDate?: string }) =>
			buildContinueWatching(played, [{ ...listed, episodes: 24, ...row }], now).recent.length;
		// episode 4 aired 5 days ago, airs in 2 days, aired 12 days ago, aired 15 weeks ago
		expect(shown({ nextAiringAt })).toBe(1);
		expect(shown({ nextAiringAt, lastAiredEpisode: 3 })).toBe(1);
		expect(shown({ nextAiringAt, lastAiredEpisode: 5 })).toBe(1);
		expect(shown({ nextAiringAt, lastAiredEpisode: 18 })).toBe(0);
		// the show ended yesterday: episode 4 was the last one, or aired 8 weeks before the last one
		const endDate = new Date(now - 24 * 60 * 60 * 1000).toISOString();
		expect(shown({ endDate })).toBe(1);
		expect(shown({ endDate, lastAiredEpisode: 12 })).toBe(0);
	});

	test("keeps a title you are in the middle of in continue watching, however old its files are", () => {
		const indexedLongAgo = { ...listed, endDate: "2020-01-01", episodeSeenAt: { "4": new Date(now - CONTINUE_STALE_MS - 1000).toISOString() } };
		const played = [{ animeId: 1, episode: 3, playedAt: new Date(now - 1000).toISOString() }];
		expect(buildContinueWatching(played, [indexedLongAgo], now).recent.map((item) => item.animeId)).toEqual([1]);
		expect(buildContinueWatching([], [indexedLongAgo], now).older.map((item) => item.animeId)).toEqual([1]);
	});

	test("skips a file whose episode airs after the 7 day gap", () => {
		const early = {
			...listed,
			status: "Plan to watch",
			episodesWatched: 0,
			lastAiredEpisode: 0,
			nextAiringAt: new Date(now + 8 * 24 * 60 * 60 * 1000).toISOString(),
			libraryEpisodes: [1],
		};
		expect(buildContinueWatching([], [early], now)).toEqual({ recent: [], earlier: [], older: [] });
	});
});

describe("buildAiringSoon", () => {
	const nowDate = new Date(2026, 8, 6, 12);
	const now = nowDate.getTime();

	function row(id: number, when: Date, extra?: Partial<typeof listed>): typeof listed & { nextAiringAt: string } {
		return {
			...listed,
			id,
			title: `Show ${id}`,
			nextAiringAt: when.toISOString(),
			...extra,
		};
	}

	test("groups by local day and drops past and beyond 7 days", () => {
		const groups = buildAiringSoon(
			[
				row(1, new Date(2026, 8, 6, 18)),
				row(2, new Date(2026, 8, 7, 10)),
				row(3, addDays(startOfDay(nowDate), 3)),
				row(4, new Date(now + SEVEN_DAYS_MS + 60_000)),
				row(5, new Date(now - 60_000)),
			],
			new Set(),
			now,
		);
		expect(groups.map((group) => group.label)).toEqual(["Today, 6 Sep", "Tomorrow, 7 Sep", "Wed 9 Sep"]);
		expect(groups[0]?.items.map((item) => item.animeId)).toEqual([1]);
		expect(groups[1]?.items.map((item) => item.animeId)).toEqual([2]);
		expect(groups[2]?.items.map((item) => item.animeId)).toEqual([3]);
	});

	test("skips already watched next episodes", () => {
		const groups = buildAiringSoon([row(1, new Date(2026, 8, 6, 18), { lastAiredEpisode: 4, episodesWatched: 5 })], new Set(), now);
		expect(groups).toEqual([]);
	});

	test("omits ids already in continue watching", () => {
		const groups = buildAiringSoon([row(1, new Date(2026, 8, 6, 18))], new Set([1]), now);
		expect(groups).toEqual([]);
	});
});

describe("buildUpcoming", () => {
	test("omits ids already in the airing columns", () => {
		expect(
			buildUpcoming(
				[
					{ ...listed, id: 1, airingStatus: "Not yet released" },
					{ ...listed, id: 2, title: "Other", airingStatus: "Not yet released" },
				],
				new Set([1]),
			).map((item) => item.id),
		).toEqual([2]);
	});
});

test("formatCountdown picks the two largest units and stops at zero", () => {
	expect(formatCountdown(((2 * 24 + 3) * 3600 + 59) * 1000)).toBe("2d 3h");
	expect(formatCountdown((18 * 3600 + 22 * 60 + 5) * 1000)).toBe("18h 22m");
	expect(formatCountdown((4 * 60 + 5) * 1000)).toBe("4m 05s");
	expect(formatCountdown(0)).toBeNull();
	expect(formatCountdown(-1000)).toBeNull();
});

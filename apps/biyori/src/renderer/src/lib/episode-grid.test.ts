import { describe, expect, test } from "bun:test";
import { currentBlock, episodeGrid, episodeState, episodeWindow, matchesEpisodeFilter, paneAnchorIndex } from "./episode-grid";

describe("episodeGrid", () => {
	test("finished show: every episode aired", () => {
		expect(episodeGrid({ episodes: 12, airingStatus: "Finished airing", lastAiredEpisode: null, progress: 0, localMax: 0 })).toEqual({ aired: 12, total: 12 });
	});
	test("airing show with unknown total ends one past the last aired", () => {
		expect(episodeGrid({ episodes: 0, airingStatus: "Currently airing", lastAiredEpisode: 1155, progress: 1125, localMax: 1140 })).toEqual({ aired: 1155, total: 1156 });
	});
	test("unknown total still reaches files past the aired count", () => {
		expect(episodeGrid({ episodes: 0, airingStatus: "Currently airing", lastAiredEpisode: 3, progress: 0, localMax: 5 }).total).toBe(5);
	});
});

describe("episodeState", () => {
	const local = new Set([6, 7]);
	test("orders watched > library > aired > upcoming", () => {
		expect(episodeState(5, 5, local, 8)).toBe("watched");
		expect(episodeState(6, 5, local, 8)).toBe("library");
		expect(episodeState(8, 5, local, 8)).toBe("aired");
		expect(episodeState(9, 5, local, 8)).toBe("upcoming");
	});
});

describe("currentBlock", () => {
	test("not started opens the first block", () => {
		expect(currentBlock(0, 1155)).toBe(0);
	});
	test("opens the block of the next episode", () => {
		expect(currentBlock(49, 1155)).toBe(0);
		expect(currentBlock(50, 1155)).toBe(1);
		expect(currentBlock(1120, 1155)).toBe(22);
	});
	test("finished opens the last block", () => {
		expect(currentBlock(1155, 1155)).toBe(23);
	});
});

describe("matchesEpisodeFilter", () => {
	test("missing is aired, unwatched and without a file", () => {
		expect(matchesEpisodeFilter("aired", false, "missing")).toBe(true);
		expect(matchesEpisodeFilter("watched", false, "missing")).toBe(false);
		expect(matchesEpisodeFilter("upcoming", false, "missing")).toBe(false);
	});
	test("unwatched skips watched and upcoming", () => {
		expect(matchesEpisodeFilter("library", true, "unwatched")).toBe(true);
		expect(matchesEpisodeFilter("upcoming", false, "unwatched")).toBe(false);
	});
	test("in library counts watched files too", () => {
		expect(matchesEpisodeFilter("watched", true, "library")).toBe(true);
	});
});

describe("paneAnchorIndex", () => {
	test("centres the next episode", () => {
		expect(paneAnchorIndex([101, 102, 103], 102)).toEqual({ index: 1, align: "center" });
	});
	test("a block all behind the next episode opens at its end", () => {
		expect(paneAnchorIndex([1, 2, 3], 60)).toEqual({ index: 2, align: "end" });
	});
	test("a block ahead of it opens at the top", () => {
		expect(paneAnchorIndex([101, 102], 50)).toBeNull();
		expect(paneAnchorIndex([], 5)).toBeNull();
	});
});

describe("episodeWindow", () => {
	test("centres, clamps to the ends and handles unknown totals", () => {
		expect(episodeWindow(22, 24)).toEqual([20, 21, 22, 23, 24]);
		expect(episodeWindow(1, 24)).toEqual([1, 2, 3, 4, 5]);
		expect(episodeWindow(2, 3)).toEqual([1, 2, 3]);
		expect(episodeWindow(10, 0)).toEqual([8, 9, 10, 11, 12]);
	});
});

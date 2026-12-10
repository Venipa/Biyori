import { describe, expect, test } from "bun:test";
import { episodeGrid, episodeState } from "./episode-grid";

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

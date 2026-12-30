import { describe, expect, test } from "bun:test";
import { fileMatchEpisode, fileMatchesUnder, fileSearchText, findFileMatch, withFileMatches } from "./file-matches";

const root = "/Volumes/NAS/Anime Movies";
const match = (name: string, animeId: number) => ({ path: `${root}/${name}`, animeId, episode: 1 });

describe("withFileMatches", () => {
	test("a hand match replaces the scanner's wrong one and adds a file it missed", () => {
		const hits = [match("One Piece Movies/Film Gold.mkv", 141902), match("Suzume.mkv", 142770)];
		expect(withFileMatches(hits, [match("One Piece Movies/Film Gold.mkv", 21335), match("Paprika.mkv", 1943)])).toEqual([
			match("Suzume.mkv", 142770),
			match("One Piece Movies/Film Gold.mkv", 21335),
			match("Paprika.mkv", 1943),
		]);
	});

	test("recognizes the file when Windows spells its path differently", () => {
		const byHand = { path: "z:/anime/Paprika.mkv", animeId: 1943 };
		expect(withFileMatches([{ path: "Z:\\Anime\\Paprika.mkv", animeId: 5 }], [byHand])).toEqual([byHand]);
	});
});

test("only hand matches of the scanned folders count, and ignored folders stay out", () => {
	const matches = [match("Paprika.mkv", 1), match("Extras/Trailer.mkv", 2), { path: "/Volumes/NAS/TV Anime/Show/01.mkv", animeId: 3, episode: 1 }];
	expect(fileMatchesUnder(matches, [root], [`${root}/Extras`]).map((entry) => entry.animeId)).toEqual([1]);
	expect(fileMatchesUnder(matches, [`${root}/Paprika.mkv`], []).map((entry) => entry.animeId)).toEqual([1]);
});

test("finds a match through the long-path form a player reports", () => {
	expect(findFileMatch([{ path: "Z:\\Anime\\Paprika.mkv", animeId: 7, episode: 1 }], "\\\\?\\Z:\\anime\\Paprika.mkv")?.animeId).toBe(7);
});

test("a number the anime has no episode for is part of the title", () => {
	expect(fileMatchEpisode(2, 1)).toBe(1);
	expect(fileMatchEpisode(2, 3)).toBe(2);
	expect(fileMatchEpisode(14, 0)).toBe(14);
	expect(fileMatchEpisode(null, 3)).toBe(1);
});

test("search text drops release tags", () => {
	expect(fileSearchText("Her.Blue.Sky.2019.1080p.BluRay.Dual-Audio.Opus.5.1.x265-YURASUKA.mkv")).toBe("Her Blue Sky");
	expect(fileSearchText("[Orphan] Space Fantasia 2001 Nights (LD) [70C0CA5D].mkv")).toBe("Space Fantasia");
	expect(fileSearchText("(2013) Little Witch Academia.mkv")).toBe("Little Witch Academia");
	expect(fileSearchText("The_Sky_Crawlers_(2008)_[1080p,BluRay,x264,DTS-ES]_-_gg-THORA.mkv")).toBe("The Sky Crawlers - gg-THORA");
	expect(fileSearchText("[1080p].mkv")).toBe("[1080p]");
});

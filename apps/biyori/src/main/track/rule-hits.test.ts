import { expect, test } from "bun:test";
import { applyFolderRulesToHits } from "./rule-hits";

const folder = "/NAS/TV Anime/Girls Bravo";
const secondSeason = { path: folder, season: 2, from: 1, to: 13, animeId: 487, offset: 0 };
const hit = (path: string, animeId: number, episode: number) => ({ path: `${folder}/${path}`, animeId, episode, size: 1, group: "", resolution: "" });

test("a rule also places files the scanner matched to nothing, and the rest stay unmatched", async () => {
	const first = hit("Season 1/Girls Bravo - S01E01.mkv", 241, 1);
	const second = hit("Season 2/Girls Bravo - S02E01.mkv", 0, 1);
	const uncovered = hit("Season 3/Girls Bravo - S03E01.mkv", 0, 1);
	const pastRule = hit("Season 2/Girls Bravo - S02E14.mkv", 0, 14);
	expect(await applyFolderRulesToHits([secondSeason], [first, second, uncovered, pastRule])).toEqual([first, { ...second, animeId: 487 }]);
	expect(await applyFolderRulesToHits([], [first, second])).toEqual([first]);
	// the scan reads a file together with its neighbours, so its number beats what the name says alone
	const absolute = hit("Season 2/Girls Bravo S2 - 1080.mkv", 0, 5);
	expect(await applyFolderRulesToHits([secondSeason], [absolute])).toEqual([{ ...absolute, animeId: 487 }]);
});

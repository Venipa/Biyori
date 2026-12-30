import { expect, test } from "bun:test";
import { betterSeriesFolder, shownFolder, sortEpisodeFiles } from "./episode-files";

test("keeps files outside the saved folder and puts the regular episode before a special of the same number", () => {
	const show = "/NAS/TV/Birdy";
	const file = (path: string, episode: number) => ({ path, episode });
	const files = [file(`${show}/Specials/Birdy - S00E01.mkv`, 1), file(`${show}/Season 1/Birdy - S01E02.mkv`, 2), file(`${show}/Season 1/Birdy - S01E01.mkv`, 1)];
	// the folder was taken from the first file a scan matched, here a special
	expect(sortEpisodeFiles(files, `${show}/Specials`)).toEqual([files[2], files[0], files[1]]);
	const copies = [file("/NAS/A/Show - 01.mkv", 1), file("/NAS/B/Show - 01.mkv", 1)];
	expect(sortEpisodeFiles(copies, "/NAS/B")).toEqual([copies[1], copies[0]]);
});

test("a title's folder is the one with its regular episodes, and only a specials folder is ever replaced", () => {
	const show = "/NAS/TV/Railgun";
	const special = `${show}/Specials/Railgun - S00E04.mkv`;
	const season = [`${show}/Season 1/Railgun - S01E01.mkv`, `${show}/Season 1/Railgun - S01E02.mkv`];
	expect(betterSeriesFolder("", [special, ...season])).toBe(`${show}/Season 1`);
	expect(betterSeriesFolder(`${show}/Specials`, [special, ...season])).toBe(`${show}/Season 1`);
	expect(betterSeriesFolder("D:\\TV\\Railgun\\Specials\\", ["D:\\TV\\Railgun\\Season 1\\Railgun - S01E01.mkv"])).toBe("D:\\TV\\Railgun\\Season 1");
	// a folder the user chose, or one that already works
	expect(betterSeriesFolder(show, [special, ...season])).toBeNull();
	expect(betterSeriesFolder("/NAS/TV/Other copy", season)).toBeNull();
	// an OVA that only has specials
	expect(betterSeriesFolder("", [special])).toBe(`${show}/Specials`);
	expect(betterSeriesFolder(`${show}/Specials`, [special])).toBeNull();
	expect(betterSeriesFolder("", [])).toBeNull();
});

test("a title without a saved folder shows the one its files are in", () => {
	const movie = [{ path: "/NAS/Anime Movies/You're Under Arrest.mkv" }];
	expect(shownFolder("", movie)).toBe("/NAS/Anime Movies");
	expect(shownFolder("/NAS/TV/Birdy", movie)).toBe("/NAS/TV/Birdy");
	expect(shownFolder("", [])).toBe("");
});

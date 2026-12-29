import { expect, test } from "bun:test";
import { sortEpisodeFiles } from "./episode-files";

test("keeps files outside the saved folder and puts the regular episode before a special of the same number", () => {
	const show = "/NAS/TV/Birdy";
	const file = (path: string, episode: number) => ({ path, episode });
	const files = [file(`${show}/Specials/Birdy - S00E01.mkv`, 1), file(`${show}/Season 1/Birdy - S01E02.mkv`, 2), file(`${show}/Season 1/Birdy - S01E01.mkv`, 1)];
	// the folder was taken from the first file a scan matched, here a special
	expect(sortEpisodeFiles(files, `${show}/Specials`)).toEqual([files[2], files[0], files[1]]);
	const copies = [file("/NAS/A/Show - 01.mkv", 1), file("/NAS/B/Show - 01.mkv", 1)];
	expect(sortEpisodeFiles(copies, "/NAS/B")).toEqual([copies[1], copies[0]]);
});

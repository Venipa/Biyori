import { describe, expect, test } from "bun:test";
import {
	folderDisplayName,
	folderPathExists,
	insideAnyFolder,
	isPathInsideFolder,
	libraryAllows,
	longestContainingFolder,
	normalizeFolderPath,
	sameFolderPath,
	topSubfolder,
} from "./folder-path";

describe("folder paths", () => {
	test("strips trailing separators except drive roots", () => {
		expect(normalizeFolderPath("D:\\Anime\\")).toBe("D:\\Anime");
		expect(normalizeFolderPath("C:\\")).toBe("C:\\");
		expect(normalizeFolderPath("/")).toBe("/");
	});

	test("treats trailing-slash and mixed-case paths as the same folder", () => {
		expect(sameFolderPath("D:\\Anime\\", "d:/anime")).toBe(true);
		expect(folderPathExists([{ path: "D:\\Anime" }], "d:\\anime\\")).toBe(true);
	});

	test("uses the last path segment as the folder name", () => {
		expect(folderDisplayName("D:\\Anime\\Show")).toBe("Show");
		expect(folderDisplayName("C:\\")).toBe("C:");
	});

	test("finds the subfolder of the library folder a file is in", () => {
		expect(topSubfolder("/NAS/Movies/", "/NAS/Movies/One Piece/Films/Red.mkv")).toBe("/NAS/Movies/One Piece");
		expect(topSubfolder("D:\\", "D:\\Films\\Red.mkv")).toBe("D:\\Films");
		expect(topSubfolder("/NAS/Movies", "/NAS/Movies/Red.mkv")).toBeNull();
	});

	test("checking many folders at once agrees with checking each", () => {
		const folders = ["D:\\Anime\\Show", "/nas/tv/", "E:\\"];
		const inside = insideAnyFolder(folders);
		for (const path of [
			"d:/anime/show/S1/01.mkv",
			"D:\\Anime\\Show",
			"D:\\Anime\\Show 2\\01.mkv",
			"/NAS/TV/a.mkv",
			"/nas/tvshows/a.mkv",
			"E:\\a.mkv",
			"\\\\?\\E:\\x\\a.mkv",
			"a.mkv",
		]) {
			expect([path, inside(path)]).toEqual([path, folders.some((folder) => isPathInsideFolder(path, folder))]);
		}
		expect(insideAnyFolder([])("D:\\a.mkv")).toBe(false);
	});

	test("does not treat a prefix sibling as inside the library folder", () => {
		expect(isPathInsideFolder("D:\\AnimeExtra\\ep.mkv", "D:\\Anime")).toBe(false);
		expect(isPathInsideFolder("D:\\Anime\\show\\ep.mkv", "D:\\Anime")).toBe(true);
	});

	test("picks the longest containing library root", () => {
		expect(longestContainingFolder("D:\\Anime\\Kids\\ep.mkv", ["D:\\Anime", "D:\\Anime\\Kids"])).toBe("D:\\Anime\\Kids");
		expect(longestContainingFolder("E:\\Other\\ep.mkv", ["D:\\Anime"])).toBe(null);
	});
});

test("libraryAllows follows Taiga's outside-library rule", () => {
	const roots = ["D:\\Anime", "\\\\nas\\anime"];
	expect(libraryAllows("D:\\Anime\\Frieren\\07.mkv", roots, true)).toBe(true);
	expect(libraryAllows("C:\\Users\\me\\Downloads\\07.mkv", roots, true)).toBe(false);
	expect(libraryAllows("\\\\NAS\\Anime\\x.mkv", roots, true)).toBe(true);
	expect(libraryAllows("D:\\Anime2\\x.mkv", roots, true)).toBe(false);
	expect(libraryAllows(null, roots, true)).toBe(true);
	expect(libraryAllows("C:\\x.mkv", [], true)).toBe(true);
	expect(libraryAllows("C:\\x.mkv", roots, false)).toBe(true);
	// mpv.net reports long-path forms
	expect(libraryAllows("\\\\?\\D:\\Anime\\Frieren\\07.mkv", roots, true)).toBe(true);
	expect(libraryAllows("\\\\?\\UNC\\nas\\anime\\x.mkv", roots, true)).toBe(true);
	expect(libraryAllows("\\\\.\\D:\\Anime\\x.mkv", roots, true)).toBe(true);
	expect(libraryAllows("\\\\?\\C:\\Downloads\\x.mkv", roots, true)).toBe(false);
});

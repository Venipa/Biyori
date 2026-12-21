import { describe, expect, test } from "bun:test";
import { folderDisplayName, folderPathExists, isPathInsideFolder, libraryAllows, longestContainingFolder, normalizeFolderPath, sameFolderPath } from "./folder-path";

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

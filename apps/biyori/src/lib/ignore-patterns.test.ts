import { describe, expect, test } from "bun:test";
import { isIgnoredFile } from "./ignore-patterns";

const root = "/NAS/TV Anime";
const ignored = (patterns: string, file: string) => isIgnoredFile(`${root}/${file}`, [root], patterns);

describe("isIgnoredFile", () => {
	// lines from a real .plexignore
	const plex = "# Ignore ED files\n* ED*\n*[[]NCOP[]]*\n*Extras/*\n*NC/*\r\n";

	test("a .plexignore works as it does in Plex", () => {
		expect(ignored(plex, "Bleach/Bleach - ED01.mkv")).toBe(true);
		expect(ignored(plex, "Bleach/[Group] Bleach [NCOP].mkv")).toBe(true);
		expect(ignored(plex, "Bleach/Extras/Interview.mkv")).toBe(true);
		expect(ignored(plex, "Bleach/NC/01.mkv")).toBe(true);
		expect(ignored(plex, "Bleach/Bleach - 01.mkv")).toBe(false);
	});

	test("case counts, or '* ED*' would hide every Edgerunners episode", () => {
		expect(ignored(plex, "Cyberpunk/Cyberpunk Edgerunners - 01.mkv")).toBe(false);
	});

	test("a name pattern does not look at folders", () => {
		expect(ignored(plex, "Show ED Collection/Show - 01.mkv")).toBe(false);
	});

	test("a trailing slash means a folder of exactly that name, at any depth", () => {
		expect(ignored("Extras/", "Extras/a.mkv")).toBe(true);
		expect(ignored("Extras/", "Show/Season 1/Extras/a.mkv")).toBe(true);
		expect(ignored("Extras/", "Show/My Extras/a.mkv")).toBe(false);
	});

	test("Windows paths and a broken line next to a good one", () => {
		expect(isIgnoredFile("D:\\Anime\\Show\\Extras\\a.mkv", ["D:\\Anime"], "[z-a]*/x\nExtras/")).toBe(true);
	});

	test("comments and blank lines ignore nothing", () => {
		expect(ignored("# *\n\n", "Show/01.mkv")).toBe(false);
	});
});

import { describe, expect, test } from "bun:test";
import { prefDiffs, prefsPatch, titleLanguageFromService } from "./service-prefs";

describe("titleLanguageFromService", () => {
	test("AniList and Kitsu values map to Biyori's three", () => {
		expect(titleLanguageFromService("ROMAJI_STYLISED")).toBe("Romaji");
		expect(titleLanguageFromService("ENGLISH")).toBe("English");
		expect(titleLanguageFromService("NATIVE_STYLISED")).toBe("Native");
		expect(titleLanguageFromService("canonical")).toBe("Romaji");
		expect(titleLanguageFromService("english")).toBe("English");
		expect(titleLanguageFromService(null)).toBeNull();
		expect(titleLanguageFromService("klingon")).toBeNull();
	});
});

describe("prefDiffs", () => {
	const settings = { titleLanguage: "Romaji" as const, showAdult: false };
	test("only what the service says and differs", () => {
		const diffs = prefDiffs({ titleLanguage: "English", showAdult: null, ratingSystem: null }, settings);
		expect(diffs).toEqual([{ key: "titleLanguage", service: "English", biyori: "Romaji" }]);
		expect(prefsPatch(diffs)).toEqual({ titleLanguage: "English" });
	});
	test("same values and unknown prefs give nothing", () => {
		expect(prefDiffs({ titleLanguage: "Romaji", showAdult: false, ratingSystem: "advanced" }, settings)).toEqual([]);
		expect(prefDiffs(null, settings)).toEqual([]);
	});
});

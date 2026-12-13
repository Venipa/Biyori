import { describe, expect, test } from "bun:test";
import { foldText, textIncludes } from "./title-search";

describe("foldText", () => {
	test("strips accents and punctuation", () => {
		expect(foldText("Pokémon: Re-Zero!")).toBe("pokemon re zero");
		expect(foldText("ガンダム")).not.toBe(foldText("カンタム"));
	});
});

describe("textIncludes", () => {
	test("ignores accents, punctuation and spacing", () => {
		expect(textIncludes("Pokémon", "pokemon")).toBe(true);
		expect(textIncludes("Kaguya-sama", "kaguya sama")).toBe(true);
		expect(textIncludes("Re:Zero", "rezero")).toBe(true);
		expect(textIncludes("Jujutsu", "jujustu")).toBe(false);
	});
});

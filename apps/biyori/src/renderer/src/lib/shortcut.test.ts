import { describe, expect, test } from "bun:test";
import { formatShortcut, matchesShortcut, SHORTCUTS } from "./shortcut";

const thin = String.fromCodePoint(0x2009);
const press = (key: string, mods: Partial<Record<"ctrlKey" | "metaKey" | "altKey" | "shiftKey", boolean>> = {}) => ({
	key,
	ctrlKey: false,
	metaKey: false,
	altKey: false,
	shiftKey: false,
	...mods,
});

describe("shortcuts", () => {
	test("labels use the platform's keys", () => {
		expect(formatShortcut(SHORTCUTS.playNext, true)).toBe(`⌘${thin}N`);
		expect(formatShortcut(SHORTCUTS.playNext, false)).toBe("Ctrl+N");
		expect(formatShortcut(SHORTCUTS.searchAll, true)).toBe(`⌘${thin}↵`);
		expect(formatShortcut(SHORTCUTS.searchAll, false)).toBe("Ctrl+↵");
		expect(formatShortcut(SHORTCUTS.back, true)).toBe(`⌥${thin}←`);
		expect(formatShortcut(SHORTCUTS.back, false)).toBe("Alt+Left");
	});

	test("Mod is Cmd on macOS and Ctrl elsewhere", () => {
		expect(matchesShortcut(press("n", { metaKey: true }), SHORTCUTS.playNext, true)).toBe(true);
		expect(matchesShortcut(press("n", { ctrlKey: true }), SHORTCUTS.playNext, true)).toBe(false);
		expect(matchesShortcut(press("n", { ctrlKey: true }), SHORTCUTS.playNext, false)).toBe(true);
		expect(matchesShortcut(press("n", { metaKey: true }), SHORTCUTS.playNext, false)).toBe(false);
	});

	test("extra modifiers or another key don't match", () => {
		expect(matchesShortcut(press("N", { metaKey: true, shiftKey: true }), SHORTCUTS.playNext, true)).toBe(false);
		expect(matchesShortcut(press("n", { metaKey: true, ctrlKey: true }), SHORTCUTS.playNext, true)).toBe(false);
		expect(matchesShortcut(press("m", { metaKey: true }), SHORTCUTS.playNext, true)).toBe(false);
		expect(matchesShortcut(press("n"), SHORTCUTS.playNext, true)).toBe(false);
	});

	test("named keys match the browser's key names", () => {
		expect(matchesShortcut(press("Enter", { metaKey: true }), SHORTCUTS.searchAll, true)).toBe(true);
		expect(matchesShortcut(press("ArrowLeft", { altKey: true }), SHORTCUTS.back, true)).toBe(true);
		expect(matchesShortcut(press("ArrowRight", { altKey: true }), SHORTCUTS.back, true)).toBe(false);
	});
});

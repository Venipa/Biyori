import { describe, expect, test } from "bun:test";
import { isFullscreenShortcut } from "./fullscreen";

const key = (overrides: Partial<Parameters<typeof isFullscreenShortcut>[0]>) => ({
	type: "keyDown" as const,
	key: "unknown",
	control: false,
	alt: false,
	shift: false,
	meta: false,
	...overrides,
});

describe("isFullscreenShortcut", () => {
	test("plain F11 toggles full screen on Windows and Linux", () => {
		expect(isFullscreenShortcut(key({ key: "F11" }), false)).toBe(true);
	});

	test("chords with F11 belong to something else", () => {
		expect(isFullscreenShortcut(key({ key: "F11", control: true }), false)).toBe(false);
		expect(isFullscreenShortcut(key({ key: "F11", shift: true }), false)).toBe(false);
	});

	test("ignores the key release, or it would toggle twice", () => {
		expect(isFullscreenShortcut(key({ key: "F11", type: "keyUp" }), false)).toBe(false);
	});

	test("macOS keeps the system shortcut", () => {
		expect(isFullscreenShortcut(key({ key: "f", control: true, meta: true }), true)).toBe(true);
		expect(isFullscreenShortcut(key({ key: "F11" }), true)).toBe(false);
	});
});

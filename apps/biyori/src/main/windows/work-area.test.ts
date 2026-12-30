import { describe, expect, test } from "bun:test";
import { clampRectToWorkArea, fitWindowSize, maximizeOnceShown } from "./work-area";

describe("clampRectToWorkArea", () => {
	const workArea = { x: 100, y: 50, width: 800, height: 600 };

	test("keeps a window that already fits", () => {
		expect(clampRectToWorkArea({ x: 120, y: 80, width: 400, height: 300 }, workArea)).toEqual({
			x: 120,
			y: 80,
			width: 400,
			height: 300,
		});
	});

	test("shrinks and shifts a window that overflows the work area", () => {
		expect(clampRectToWorkArea({ x: 50, y: 10, width: 2000, height: 2000 }, workArea)).toEqual({
			x: 100,
			y: 50,
			width: 800,
			height: 600,
		});
	});
});

describe("fitWindowSize", () => {
	test("keeps a window that fits the work area", () => {
		expect(fitWindowSize({ width: 1200, height: 960, minWidth: 960, minHeight: 800 }, { x: 0, y: 0, width: 1920, height: 1040 })).toEqual({
			width: 1200,
			height: 960,
			minWidth: 960,
			minHeight: 800,
		});
	});

	test("caps a minimum larger than the work area, so the window can still be maximized", () => {
		// 1920x1080 at 125%: 1440x810 logical, the panel leaves 778
		expect(fitWindowSize({ width: 1200, height: 960, minWidth: 960, minHeight: 800 }, { x: 0, y: 0, width: 1440, height: 778 })).toEqual({
			width: 1200,
			height: 778,
			minWidth: 960,
			minHeight: 778,
		});
	});

	test("shrinks the width too, and keeps sizes without a minimum untouched", () => {
		expect(fitWindowSize({ width: 1200, height: 960 }, { x: 0, y: 0, width: 1024, height: 700 })).toEqual({ width: 1024, height: 700 });
	});

	test("ignores an empty work area, e.g. before a display is known", () => {
		expect(fitWindowSize({ width: 1200, height: 960, minHeight: 800 }, { x: 0, y: 0, width: 0, height: 0 })).toEqual({
			width: 1200,
			height: 960,
			minHeight: 800,
		});
	});
});

test("a hidden window is maximized when it is shown, not before", () => {
	const calls: string[] = [];
	let onShow = () => {};
	const waits = maximizeOnceShown({ isVisible: () => false, maximize: () => calls.push("maximize"), once: (_, listener) => (onShow = listener) });
	expect([calls.length, waits()]).toEqual([0, true]);
	onShow();
	expect([calls.length, waits()]).toEqual([1, false]);
});

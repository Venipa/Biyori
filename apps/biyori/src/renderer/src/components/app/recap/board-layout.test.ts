import { describe, expect, test } from "bun:test";
import { BOARD_HEIGHT, BOARD_WIDTH, boardLayout, splitRows } from "./board-layout";

describe("recap board layout", () => {
	test("facts fill one or two rows, the upper one has at most three", () => {
		expect([0, 1, 3, 4, 7, 8].map((count) => splitRows(Array.from({ length: count })).map((row) => row.length))).toEqual([[], [1], [3], [2, 2], [3, 4], [3, 5]]);
	});

	test("every row reaches both page edges, the last one the bottom, and text keeps room", () => {
		for (const rows of [
			[[1]],
			[[5, 3]],
			[[5, 3], [1]],
			[
				[5, 3],
				[1, 1, 1],
				[1, 1, 1, 1],
			],
			[
				[5, 3],
				[1, 1.15, 1],
				[0.9, 0.9, 0.9, 1.35, 1.1],
			],
		]) {
			const layout = boardLayout(rows);
			for (const row of layout) {
				expect(row[0].left).toBe(0);
				const last = row[row.length - 1];
				expect(last.left + last.width).toBeCloseTo(BOARD_WIDTH);
				expect(row.every((panel) => panel.text.width > 200)).toBe(true);
			}
			expect(Math.max(...layout[layout.length - 1].map((panel) => panel.top + panel.height))).toBeCloseTo(BOARD_HEIGHT);
		}
	});
});

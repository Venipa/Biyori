import { describe, expect, test } from "bun:test";
import { forwardTop } from "./history-nav";

describe("forwardTop", () => {
	test("back keeps the forward trail, a push cuts it", () => {
		let top = forwardTop(0, 1, "PUSH");
		top = forwardTop(top, 2, "PUSH");
		top = forwardTop(top, 1, "BACK");
		expect(top).toBe(2);
		top = forwardTop(top, 0, "GO");
		expect(top).toBe(2);
		expect(forwardTop(top, 1, "PUSH")).toBe(1);
		expect(forwardTop(top, 0, "REPLACE")).toBe(2);
	});
});

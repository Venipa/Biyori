import { describe, expect, test } from "bun:test";
import { cssFontFamily, fontFamilies } from "./font-family";

describe("cssFontFamily", () => {
	test("quotes plain names", () => {
		expect(cssFontFamily("Segoe UI")).toBe('"Segoe UI"');
	});
	test("escapes quotes and backslashes", () => {
		expect(cssFontFamily('A"B\\C')).toBe('"A\\"B\\\\C"');
	});
});

describe("fontFamilies", () => {
	test("dedupes, sorts and drops hidden families", () => {
		expect(fontFamilies([{ family: "Segoe UI" }, { family: "Arial" }, { family: "Segoe UI" }, { family: ".SF NS" }, { family: "" }])).toEqual(["Arial", "Segoe UI"]);
	});
});

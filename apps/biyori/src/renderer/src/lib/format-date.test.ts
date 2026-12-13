import { describe, expect, test } from "bun:test";
import { formatLocalDate } from "./format-date";

describe("formatLocalDate", () => {
	test("reads like text and keeps partial dates partial", () => {
		expect(formatLocalDate("2020-09-30")).toBe("Sep 30, 2020");
		expect(formatLocalDate("2020-09")).toBe("Sep 2020");
		expect(formatLocalDate("2020")).toBe("2020");
		expect(formatLocalDate(null)).toBe("-");
	});
});

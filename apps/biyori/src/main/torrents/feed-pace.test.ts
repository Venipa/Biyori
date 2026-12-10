import { describe, expect, test } from "bun:test";
import { backoffMs, firstFetchDelay } from "./feed-pace";

const MIN = 60_000;
const HOUR = 60 * MIN;

describe("feed pace", () => {
	test("restart soon after a fetch waits for the rest of the interval", () => {
		expect(firstFetchDelay(10 * MIN, 0, 0, HOUR, 4000)).toBe(50 * MIN);
	});

	test("restart long after a fetch checks after the short delay", () => {
		expect(firstFetchDelay(5 * HOUR, 0, 0, HOUR, 4000)).toBe(4000);
	});

	test("backoff wins over the interval", () => {
		expect(firstFetchDelay(0, -2 * HOUR, 3 * HOUR, HOUR, 4000)).toBe(3 * HOUR);
	});

	test("retry-after seconds, date, missing, clamped", () => {
		expect(backoffMs("600", 0)).toBe(600_000);
		expect(backoffMs(new Date(2 * HOUR).toUTCString(), 0)).toBe(2 * HOUR);
		expect(backoffMs(null, 0)).toBe(HOUR);
		expect(backoffMs("1", 0)).toBe(5 * MIN);
		expect(backoffMs("999999", 0)).toBe(24 * HOUR);
	});
});

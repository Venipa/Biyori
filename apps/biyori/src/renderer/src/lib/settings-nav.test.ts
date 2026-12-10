import { describe, expect, test } from "bun:test";
import { settingsLeaveBlocked } from "./settings-nav";

describe("settingsLeaveBlocked", () => {
	test("blocks leaving to another app page with unsaved changes", () => {
		expect(settingsLeaveBlocked(true, "/app/history")).toBe(true);
	});
	test("keeps the draft between settings pages", () => {
		expect(settingsLeaveBlocked(true, "/app/settings/library")).toBe(false);
	});
	test("never holds log out to onboarding", () => {
		expect(settingsLeaveBlocked(true, "/onboarding")).toBe(false);
	});
	test("lets a clean form go anywhere", () => {
		expect(settingsLeaveBlocked(false, "/app/history")).toBe(false);
	});
});

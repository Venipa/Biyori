import { describe, expect, test } from "bun:test";
import { argvIsStartupLaunch, linuxAutostartDesktopEntry, markerSkipsScan, quoteDesktopExecArg, SKIP_MARKER_MAX_AGE_MS, STARTUP_FLAG, windowsLoginItemArgs } from "./startup-login";

describe("startup login helpers", () => {
	test("detects argv flag and mac login item fields", () => {
		expect(argvIsStartupLaunch(["biyori"])).toBe(false);
		expect(argvIsStartupLaunch(["biyori", STARTUP_FLAG])).toBe(true);
		expect(argvIsStartupLaunch(["biyori"], { wasOpenedAtLogin: true })).toBe(true);
	});

	test("quotes desktop Exec paths with spaces", () => {
		expect(quoteDesktopExecArg("/opt/Biyori/biyori")).toBe("/opt/Biyori/biyori");
		expect(quoteDesktopExecArg("/opt/Biyori App/biyori")).toBe('"/opt/Biyori App/biyori"');
	});

	test("writes an XDG autostart desktop entry", () => {
		const body = linuxAutostartDesktopEntry({
			name: "Biyori",
			execArgs: ["/opt/Biyori/biyori", STARTUP_FLAG],
		});
		expect(body).toContain("Name=Biyori");
		expect(body).toContain(`Exec=/opt/Biyori/biyori ${STARTUP_FLAG}`);
		expect(body).toContain("X-GNOME-Autostart-enabled=true");
	});

	test("keeps windows squirrel-style login args", () => {
		expect(windowsLoginItemArgs("/opt/biyori/biyori.exe")).toEqual(["--processStart", '"biyori.exe"', STARTUP_FLAG]);
	});
});

describe("skip-scan marker", () => {
	const now = 1_000_000_000;
	test("a fresh marker from the update skips the scan", () => {
		expect(markerSkipsScan(now - 30_000, now)).toBe(true);
		expect(markerSkipsScan(now - SKIP_MARKER_MAX_AGE_MS, now)).toBe(true);
	});

	test("an old, future or broken marker does not", () => {
		expect(markerSkipsScan(now - SKIP_MARKER_MAX_AGE_MS - 1, now)).toBe(false);
		expect(markerSkipsScan(now + 5_000, now)).toBe(false);
		expect(markerSkipsScan(Number.NaN, now)).toBe(false);
	});
});

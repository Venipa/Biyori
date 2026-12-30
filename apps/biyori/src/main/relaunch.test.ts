import { describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {} }));
const { relaunchArgs } = await import("./relaunch");

describe("relaunchArgs", () => {
	test("drops the display server a previous relaunch forced, so a new choice applies", () => {
		expect(relaunchArgs(["/tmp/.mount_x/biyori", "--hidden", "--ozone-platform=x11", "--biyori-display-relaunched"])).toEqual(["--hidden"]);
	});

	test("keeps a display server the user passed", () => {
		expect(relaunchArgs(["/opt/biyori", "--ozone-platform=wayland"])).toEqual(["--ozone-platform=wayland"]);
	});
});

import { expect, test } from "bun:test";
import { isUnreleased } from "./release-tag";

test("a feature is next-release only while its tag is newer than the latest release", () => {
	expect(isUnreleased("v0.13.2", "v0.13.1")).toBe(true);
	expect(isUnreleased("v0.13.1", "v0.13.1")).toBe(false);
	expect(isUnreleased("v0.13.0", "v0.13.1")).toBe(false);
	expect(isUnreleased("v0.14.0", "v0.14.0-rc.1")).toBe(true);
	expect(isUnreleased("v0.13.2", null)).toBe(false);
});

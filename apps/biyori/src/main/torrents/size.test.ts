import { expect, test } from "bun:test";
import { resolutionHeight } from "./size";

test("resolution comes only from real resolution text", () => {
	expect(resolutionHeight("1920x1080")).toBe(1080);
	expect(resolutionHeight("1080p")).toBe(1080);
	expect(resolutionHeight("720")).toBe(720);
	expect(resolutionHeight("86 - Eighty Six - 05")).toBe(0);
	expect(resolutionHeight("Show 2 x265")).toBe(0);
	expect(resolutionHeight("2x12")).toBe(0);
});

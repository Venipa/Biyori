import { expect, test } from "bun:test";
import { isInMoviesFolder } from "./library-kind";

test("a series folder nested in a Movies folder keeps its own type", () => {
	const folders = [{ path: "/NAS/Movies", kind: "movies" as const }, { path: "/NAS/Movies/Shows", kind: "series" as const }, { path: "/NAS/TV" }];
	expect(isInMoviesFolder("/NAS/Movies/One Piece Movies", folders)).toBe(true);
	expect(isInMoviesFolder("/NAS/Movies/Shows/Bleach", folders)).toBe(false);
	expect(isInMoviesFolder("/NAS/TV/Bleach", folders)).toBe(false);
	expect(isInMoviesFolder("/elsewhere", folders)).toBe(false);
});

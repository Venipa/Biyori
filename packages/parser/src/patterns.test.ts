import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PLAYER_MARKERS } from "./patterns";

test("player-markers.txt matches PLAYER_MARKERS", () => {
	const fromFile = readFileSync(join(import.meta.dir, "../player-markers.txt"), "utf8")
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line && !line.startsWith("#"));
	expect(fromFile).toEqual([...PLAYER_MARKERS]);
});

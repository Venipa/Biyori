import { expect, test } from "bun:test";
import { parseBenchTable, parseDuration } from "./release-stats";

const body = `## Improvements

### Faster recognition and search
Matching is cached. Measured on a real library (4,984 files), previous build vs v0.13.0:

| | Before | v0.13.0 | |
|---|---|---|---|
| Now playing match, per check | 3.4 ms | 0.06 ms | ~57x faster |
| Full library scan | 2.6 s | 2.3 s | ~14% faster |
| Cold start | n/a | 1 s | |
| Idle | 1 s | 1 s | |

### Detection
- text
`;

test("durations", () => {
	expect(parseDuration("3.4 ms")).toBe(3.4);
	expect(parseDuration("~2.6 s")).toBe(2600);
	expect(parseDuration("n/a")).toBeNull();
});

test("parses a table with empty header cells", () => {
	const table = parseBenchTable(body);
	expect(table?.title).toBe("Faster recognition and search");
	expect(table?.caption).toBe("Measured on a real library (4,984 files), previous build vs v0.13.0");
	expect(table?.beforeLabel).toBe("Before");
	expect(table?.afterLabel).toBe("v0.13.0");
	expect(table?.rows.map((row) => row.label)).toEqual(["Now playing match, per check", "Full library scan", "Idle"]);
	expect(table?.rows[0]).toMatchObject({ pill: "~57x faster", factor: 57 });
	expect(table?.rows[0].ratio).toBeCloseTo(0.06 / 3.4);
	expect(table?.rows[1].factor).toBeNull();
	expect(table?.rows[2].pill).toBe("");
});

test("no table means null", () => {
	expect(parseBenchTable("## Changes\n- one\n| not | a table")).toBeNull();
	expect(parseBenchTable(null)).toBeNull();
});

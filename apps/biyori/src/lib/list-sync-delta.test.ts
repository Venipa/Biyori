import { describe, expect, test } from "bun:test";
import { changedSince, listDeltaSince } from "./list-sync-delta";

const now = Date.parse("2026-12-11T12:00:00.000Z");

describe("listDeltaSince", () => {
	test("new account and stamps from before delta sync import everything", () => {
		expect(listDeltaSince(null, now)).toBeNull();
		expect(listDeltaSince({ at: "2026-12-11T11:00:00.000Z" }, now)).toBeNull();
	});

	test("a full import over a day old is due again", () => {
		expect(listDeltaSince({ at: "2026-12-11T11:00:00.000Z", fullAt: "2026-12-10T11:59:59.000Z" }, now)).toBeNull();
	});

	test("otherwise fetches changes since the last sync, minus the margin", () => {
		expect(listDeltaSince({ at: "2026-12-11T11:00:00.000Z", fullAt: "2026-12-11T02:00:00.000Z" }, now)).toBe("2026-12-11T10:45:00.000Z");
	});
});

describe("changedSince", () => {
	test("keeps entries up to the first one older than the cut-off", () => {
		const entries = [{ updatedAt: 300 }, { updatedAt: 200 }, { updatedAt: 99 }, { updatedAt: 150 }];
		expect(changedSince(entries, 100)).toEqual([{ updatedAt: 300 }, { updatedAt: 200 }]);
	});
	test("all newer keeps all; a missing time counts as old", () => {
		expect(changedSince([{ updatedAt: 300 }], 100)).toHaveLength(1);
		expect(changedSince([{ updatedAt: null }, { updatedAt: 300 }], 100)).toEqual([]);
	});
});

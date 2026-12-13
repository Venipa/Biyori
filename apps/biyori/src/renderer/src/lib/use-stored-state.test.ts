import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { columnSizingSchema } from "./table-column-sizing";
import { readStored } from "./use-stored-state";

function memoryStorage(entries: Record<string, string>): Storage {
	const map = new Map(Object.entries(entries));
	return {
		get length() {
			return map.size;
		},
		clear: () => map.clear(),
		getItem: (key) => map.get(key) ?? null,
		key: (index) => [...map.keys()][index] ?? null,
		removeItem: (key) => void map.delete(key),
		setItem: (key, value) => void map.set(key, value),
	};
}

describe("readStored", () => {
	const count = z.number().int().positive();

	test("returns the stored value when it matches", () => {
		expect(readStored(memoryStorage({ n: "24" }), "n", count, 12)).toBe(24);
	});

	test("falls back when missing, not JSON, or the wrong shape", () => {
		expect(readStored(memoryStorage({}), "n", count, 12)).toBe(12);
		expect(readStored(memoryStorage({ n: "{oops" }), "n", count, 12)).toBe(12);
		expect(readStored(memoryStorage({ n: "-3" }), "n", count, 12)).toBe(12);
	});

	test("column widths keep finite positive numbers only", () => {
		const storage = memoryStorage({ ok: '{"title":280,"score":72}', zero: '{"title":0}', text: '{"title":"280"}' });
		expect(readStored(storage, "ok", columnSizingSchema, {})).toEqual({ title: 280, score: 72 });
		expect(readStored(storage, "zero", columnSizingSchema, {})).toEqual({});
		expect(readStored(storage, "text", columnSizingSchema, {})).toEqual({});
	});
});

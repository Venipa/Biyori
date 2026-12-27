import { expect, test } from "bun:test";
import { TRPCError } from "@trpc/server";
import { migratedTestDb } from "../db/test-db";
import { clearSavedResponses, readSaved, savedForADay, savedKey, saveResponse } from "./saved-responses";

const HOUR = 60 * 60 * 1000;
const now = Date.parse("2026-12-27T12:00:00Z");
const fail =
	<T>(error: Error) =>
	(): Promise<T> =>
		Promise.reject(error);

test("loads once a day, and an older copy beats an error but not a refused login", async () => {
	const { db } = migratedTestDb();
	const key = savedKey(1, "query", { id: 5 });
	expect(await savedForADay(db, key, async () => "first", now)).toBe("first");
	expect(await savedForADay(db, key, async () => "second", now + 23 * HOUR)).toBe("first");
	expect(await savedForADay(db, key, fail<string>(new Error("offline")), now + 25 * HOUR)).toBe("first");
	await expect(savedForADay(db, key, fail(new TRPCError({ code: "UNAUTHORIZED" })), now + 25 * HOUR)).rejects.toThrow();
	expect(await savedForADay(db, key, async () => "second", now + 25 * HOUR)).toBe("second");
	await expect(savedForADay(db, savedKey(1, "query", { id: 6 }), fail(new Error("offline")), now)).rejects.toThrow("offline");
});

test("another account never sees it; signing out deletes only these rows", () => {
	const { db, sqlite } = migratedTestDb();
	sqlite.run("insert into relations_cache values ('relations', 'x', '2020-01-01')");
	const key = savedKey(1, "query", {});
	saveResponse(db, key, { a: 1 }, now);
	expect(readSaved<unknown>(db, key)).toEqual({ data: { a: 1 }, savedAt: now });
	expect(readSaved(db, savedKey(2, "query", {}))).toBeNull();
	clearSavedResponses(db);
	expect(sqlite.query("select id from relations_cache").all()).toEqual([{ id: "relations" }]);
});

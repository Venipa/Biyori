import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";

const creds: Record<string, unknown> = {};
mock.module("../stores", () => ({
	accountKey: (ref: { service: string; id: number }) => `${ref.service}:${ref.id}`,
	credentialsStore: { get: (key: string) => creds[key] },
}));
const { history } = await import("../db/schema");
const { claimLegacyHistory, ownHistory } = await import("./history-account");

function testDb() {
	const sqlite = new Database(":memory:");
	sqlite.run("create table history (id text primary key, kind text not null, account text not null default '')");
	sqlite.run("insert into history (id, kind, account) values ('old', 'history', ''), ('a', 'history', 'anilist:1'), ('b', 'history', 'anilist:2')");
	// biome-ignore lint/suspicious/noExplicitAny: bun-sqlite drizzle stands in for the app's better-sqlite3 client
	return drizzle(sqlite) as any;
}
const visible = (db: ReturnType<typeof testDb>) =>
	db
		.select({ id: history.id })
		.from(history)
		.where(and(eq(history.kind, "history"), ownHistory()))
		.all()
		.map((row: { id: string }) => row.id)
		.sort();

describe("history per account", () => {
	test("each account sees its own rows plus unclaimed ones", () => {
		const db = testDb();
		creds.activeAccount = { service: "anilist", id: 2 };
		expect(visible(db)).toEqual(["b", "old"]);
	});

	test("the signed-in account claims legacy rows, so the next account does not see them", () => {
		const db = testDb();
		creds.activeAccount = { service: "anilist", id: 1 };
		claimLegacyHistory(db);
		expect(visible(db)).toEqual(["a", "old"]);
		creds.activeAccount = { service: "anilist", id: 2 };
		expect(visible(db)).toEqual(["b"]);
	});

	test("signed out claims nothing", () => {
		const db = testDb();
		creds.activeAccount = null;
		claimLegacyHistory(db);
		expect(visible(db)).toEqual(["old"]);
	});
});

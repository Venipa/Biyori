import { expect, mock, test } from "bun:test";

const calls: string[] = [];
mock.module("./hana-client", () => ({
	hana: {
		setCandidates: async () => {
			await new Promise((resolve) => setTimeout(resolve, 10));
			calls.push("set");
			return 1;
		},
	},
}));

const { ensureHanaStore, invalidateCandidateCache } = await import("./match");

// every query chain resolves to no rows
const chain: unknown = new Proxy(() => undefined, {
	get: (_target, key) => (key === "then" ? (resolve: (rows: unknown[]) => void) => resolve([]) : chain),
	apply: () => chain,
});
const db = chain as Parameters<typeof ensureHanaStore>[0];

test("a call after ensureHanaStore resolves sees the pushed set, concurrent calls share one push", async () => {
	invalidateCandidateCache();
	await Promise.all([ensureHanaStore(db), ensureHanaStore(db)]);
	expect(calls).toEqual(["set"]);
	await ensureHanaStore(db);
	expect(calls).toEqual(["set"]);
});

test("invalidating the candidate cache pushes again", async () => {
	invalidateCandidateCache();
	await ensureHanaStore(db);
	expect(calls).toEqual(["set", "set"]);
});

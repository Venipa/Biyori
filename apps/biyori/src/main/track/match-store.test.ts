import { expect, mock, test } from "bun:test";

const calls: string[] = [];
let lastInput: { candidates: Array<{ id: number; folder: string }> } | null = null;
let libraryFolders: Array<{ path: string; kind?: "series" | "movies" }> = [];
mock.module("../settings", () => ({ loadAppSettings: () => ({ libraryFolders }) }));
mock.module("./hana-client", () => ({
	hana: {
		setCandidates: async (input: typeof lastInput) => {
			lastInput = input;
			await new Promise((resolve) => setTimeout(resolve, 10));
			calls.push("set");
			return 1;
		},
	},
}));

const { ensureHanaStore, invalidateCandidateCache } = await import("./match");

// every query chain resolves to `rows` (anime with a folder count as off-list library candidates)
let rows: unknown[] = [];
const chain: unknown = new Proxy(() => undefined, {
	get: (_target, key) => (key === "then" ? (resolve: (value: unknown[]) => void) => resolve(rows) : chain),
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

test("a rebuild with the same content does not push again", async () => {
	invalidateCandidateCache();
	await ensureHanaStore(db);
	expect(calls).toEqual(["set"]);
});

test("a rebuild with changed content pushes again", async () => {
	// the same row feeds the listed query (format etc.) and the off-list one (folder)
	rows = [{ id: 7, title: "Frieren", titles: null, userSynonyms: null, episodes: 28, folder: "Z:/anime/Frieren", type: "TV", related: null }];
	invalidateCandidateCache();
	await ensureHanaStore(db);
	expect(calls).toEqual(["set", "set"]);
});

test("in a Movies folder no anime claims the subfolder for its other files", async () => {
	rows = [{ id: 141902, title: "ONE PIECE FILM: RED", titles: null, userSynonyms: null, episodes: 1, folder: "/NAS/Movies/One Piece Movies", type: "Movie", related: null }];
	const claimed = async () => {
		invalidateCandidateCache();
		await ensureHanaStore(db);
		return lastInput?.candidates.map((candidate) => candidate.folder);
	};
	libraryFolders = [{ path: "/NAS/Movies" }];
	expect(await claimed()).toContain("/NAS/Movies/One Piece Movies");
	libraryFolders = [{ path: "/NAS/Movies", kind: "movies" }];
	expect(await claimed()).toEqual([""]);
});

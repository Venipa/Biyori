import { expect, test } from "bun:test";
import { type AnimeCacheEvent, invalidateAnimeQueries } from "./invalidate-anime";

/** Records the byId refreshes one event causes; every other query is a no-op. */
function byIdRefreshes(event: AnimeCacheEvent, id?: number): unknown[] {
	const calls: unknown[] = [];
	const utils = (path: string): unknown =>
		new Proxy(() => undefined, {
			get: (_target, key) => utils(`${path}.${String(key)}`),
			apply: (_target, _self, args) => {
				if (path === ".anime.byId.invalidate") {
					calls.push(args[0] ?? "all");
				}
			},
		});
	void invalidateAnimeQueries(utils("") as Parameters<typeof invalidateAnimeQueries>[0], event, id);
	return calls;
}

test("a sync refreshes the open title, whichever it is", () => {
	expect(byIdRefreshes("synced")).toEqual(["all"]);
	expect(byIdRefreshes("list")).toEqual(["all"]);
});

test("a change to one title refreshes only that one", () => {
	expect(byIdRefreshes("watched", 7)).toEqual([{ id: 7 }]);
	expect(byIdRefreshes("watched")).toEqual([]);
});

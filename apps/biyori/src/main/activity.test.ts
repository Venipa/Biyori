import { afterEach, describe, expect, test } from "bun:test";
import {
	ACTIVITY_MAX_AGE_MS,
	completeActivity,
	dismissActivity,
	filterFreshActivities,
	getActivitySnapshot,
	pushNotice,
	resetActivityCenterForTests,
	upsertActivity,
} from "./activity";

describe("activity center", () => {
	afterEach(() => {
		resetActivityCenterForTests();
	});

	test("upsert replaces the same source", () => {
		upsertActivity({ source: "library-scan", title: "Scanning..." });
		upsertActivity({ source: "library-scan", title: "Matching..." });
		expect(getActivitySnapshot().live).toEqual([{ source: "library-scan", title: "Matching...", body: "" }]);
	});

	test("upsert keeps title and body", () => {
		upsertActivity({ source: "list-update", title: "Update One Piece", body: "Update to episode 1125" });
		expect(getActivitySnapshot().live).toEqual([{ source: "list-update", title: "Update One Piece", body: "Update to episode 1125" }]);
	});

	test("ok completion clears live without persisting", () => {
		upsertActivity({ source: "library-scan", title: "Scanning..." });
		completeActivity({ source: "library-scan", title: "Library scan", body: "3 files, 2 matched", status: "ok" });
		expect(getActivitySnapshot()).toEqual({ live: [], items: [] });
	});

	test("error completion persists one row and clears live", () => {
		upsertActivity({ source: "library-scan", title: "Scanning..." });
		completeActivity({ source: "library-scan", title: "Library scan", body: "Failed", status: "error" });
		const next = getActivitySnapshot();
		expect(next.live).toEqual([]);
		expect(next.items).toHaveLength(1);
		expect(next.items[0]?.kind).toBe("activity");
		expect(next.items[0]?.status).toBe("error");
		expect(next.items[0]?.body).toBe("Failed");
	});

	test("dismiss removes one row or all", () => {
		pushNotice({ source: "torrent", title: "a" });
		pushNotice({ source: "torrent", title: "b" });
		const [first] = getActivitySnapshot().items;
		dismissActivity(first?.id);
		expect(getActivitySnapshot().items.map((row) => row.title)).toEqual(["a"]);
		dismissActivity();
		expect(getActivitySnapshot().items).toEqual([]);
	});

	test("a notice dated in the past sorts below newer rows, and the same id stays one row", () => {
		pushNotice({ source: "torrent", title: "now" });
		const createdAt = new Date(Date.now() - 60_000).toISOString();
		pushNotice({ id: "x", source: "anilist-new-title", title: "older", createdAt });
		pushNotice({ id: "x", source: "anilist-new-title", title: "older", createdAt });
		expect(getActivitySnapshot().items.map((row) => row.title)).toEqual(["now", "older"]);
	});

	test("a notice keeps what it points at", () => {
		pushNotice({ source: "episode-ready", title: "Dandadan", target: { action: "play", animeId: 7, episode: 12 } });
		expect(getActivitySnapshot().items[0]?.target).toEqual({ action: "play", animeId: 7, episode: 12 });
	});

	test("drops rows older than 7 days", () => {
		const stale = {
			id: "old",
			kind: "notice" as const,
			source: "playback",
			title: "old",
			body: "",
			status: "ok" as const,
			createdAt: new Date(Date.now() - ACTIVITY_MAX_AGE_MS - 1).toISOString(),
			target: null,
		};
		const fresh = {
			...stale,
			id: "new",
			createdAt: new Date().toISOString(),
		};
		expect(filterFreshActivities([stale, fresh])).toEqual([fresh]);
	});
});

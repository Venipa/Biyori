import { expect, test } from "bun:test";
import type { FolderRule } from "../../lib/schemas/folder-rule";
import { migratedTestDb } from "../db/test-db";
import type { AccountService } from "../stores";
import { carryOver, withRuleService } from "./carry-over";
import { readFileMatches, removeFileMatch, saveFileMatches } from "./file-matches";

type Row = { id: number; title?: string; mal?: number; anilist?: number; episodes?: number };

function service(name: AccountService, rows: Row[]) {
	const { sqlite, db } = migratedTestDb();
	for (const row of rows) {
		sqlite.run(
			"insert into anime (id, title, type, episodes, average_score, season, airing_status, stale_at, mal_id, anilist_id) values (?, ?, 'OVA', ?, 0, '', '', 'loaded', ?, ?)",
			[row.id, row.title ?? `${name} ${row.id}`, row.episodes ?? 1, row.mal ?? null, row.anilist ?? null],
		);
	}
	return { service: name, db, sqlite };
}

/** What opening the title's page does to a stub. */
const load = (target: ReturnType<typeof service>, id: number, episodes: number) =>
	target.sqlite.run("update anime set stale_at = 'loaded', episodes = ? where id = ?", [episodes, id]);
const copies = (result: { rules: FolderRule[] }) => result.rules.filter((entry) => entry.carried);
const rule = (animeId: number, fields: Partial<FolderRule> = {}): FolderRule => ({
	id: `r${animeId}`,
	path: "/TV/Show",
	season: 0,
	from: 1,
	to: 2,
	offset: 0,
	animeId,
	title: "",
	...fields,
});

test("MyAnimeList gets AniList's matches under its own numbers, also for a title it does not know yet", () => {
	const mal = service("myanimelist", [{ id: 10 }]);
	const anilist = service("anilist", [{ id: 1, mal: 10 }, { id: 2, mal: 20, title: "Unlisted" }, { id: 3 }]);
	saveFileMatches(mal.db, [{ path: "/own.mkv", animeId: 10, episode: 5 }]);
	saveFileMatches(anilist.db, [1, 2, 3].map((id) => ({ path: `/${id}.mkv`, animeId: id, episode: id })).concat({ path: "/own.mkv", animeId: 2, episode: 1 }));
	const rules = [rule(2, { service: "anilist" }), rule(3, { service: "anilist" })];
	const carried = carryOver(mal, [anilist], rules, "Romaji");
	expect(readFileMatches(mal.db)).toEqual([
		{ path: "/own.mkv", animeId: 10, episode: 5 },
		{ path: "/1.mkv", animeId: 10, episode: 1 },
		{ path: "/2.mkv", animeId: 20, episode: 2 },
	]);
	expect(carried.paths.toSorted()).toEqual(["/1.mkv", "/2.mkv"]);
	// the rule waits until its length on MyAnimeList is known
	expect(carried).toMatchObject({ rules, unchecked: [20] });
	load(mal, 20, 1);
	expect(copies(carryOver(mal, [anilist], rules, "Romaji"))).toMatchObject([{ animeId: 20, service: "myanimelist", title: "Unlisted", from: 1, to: 2 }]);
	expect(mal.sqlite.query("select title, episodes, mal_id from anime where id = 20").get()).toEqual({ title: "Unlisted", episodes: 1, mal_id: null });
});

test("what was removed after it was taken over stays removed, and copies do not go back or on to a third service", () => {
	const mal = service("myanimelist", [{ id: 10 }]);
	const anilist = service("anilist", [{ id: 1, mal: 10 }]);
	const original = rule(1, { service: "anilist" });
	saveFileMatches(anilist.db, [{ path: "/1.mkv", animeId: 1, episode: 1 }]);
	const first = carryOver(mal, [anilist], [original], "Romaji");
	removeFileMatch(mal.db, "/1.mkv");
	expect(carryOver(mal, [anilist], first.rules, "Romaji")).toEqual({ rules: first.rules, paths: [], unresolved: [], unchecked: [] });
	expect(readFileMatches(mal.db)).toEqual([]);
	expect(carryOver(anilist, [mal], first.rules, "Romaji").rules).toEqual(first.rules);
});

test("a match or folder removed on its first service does not come back from the copy", () => {
	const mal = service("myanimelist", []);
	const anilist = service("anilist", [{ id: 1, mal: 10 }]);
	saveFileMatches(anilist.db, [{ path: "/1.mkv", animeId: 1, episode: 1 }]);
	anilist.sqlite.run("update anime set folder = '/TV/Show'");
	carryOver(mal, [anilist], [], "Romaji");
	expect(mal.sqlite.query("select id, folder from anime").all()).toEqual([{ id: 10, folder: "/TV/Show" }]);
	removeFileMatch(anilist.db, "/1.mkv");
	anilist.sqlite.run("update anime set folder = ''");
	expect(carryOver(anilist, [mal], [], "Romaji").paths).toEqual([]);
	expect(anilist.sqlite.query("select folder from anime").get()).toEqual({ folder: "" });
});

test("a folder that already has an owner keeps it, and so does a title with a folder", () => {
	const mal = service("myanimelist", [{ id: 10 }, { id: 20 }, { id: 30 }]);
	mal.sqlite.run("update anime set folder = '/TV/Taken' where id = 30");
	mal.sqlite.run("update anime set folder = '/TV/Mine' where id = 20");
	const anilist = service("anilist", [
		{ id: 1, mal: 10 },
		{ id: 2, mal: 20 },
	]);
	anilist.sqlite.run("update anime set folder = case id when 1 then '/TV/Taken' else '/TV/Other' end");
	expect(carryOver(mal, [anilist], [], "Romaji").paths).toEqual([]);
	expect(mal.sqlite.query("select folder from anime order by id").values()).toEqual([[""], ["/TV/Mine"], ["/TV/Taken"]]);
});

test("a title stored without its MyAnimeList number is reported, and taken over once the number is known", () => {
	const mal = service("myanimelist", [{ id: 10 }]);
	const anilist = service("anilist", [{ id: 1 }]);
	const rules = [rule(1, { service: "anilist" })];
	expect(carryOver(mal, [anilist], rules, "Romaji")).toEqual({ rules, paths: [], unresolved: [{ service: "anilist", id: 1 }], unchecked: [] });
	expect(copies(carryOver(mal, [anilist], rules, "Romaji", [{ anilistId: 1, malId: 10 }])).map((entry) => entry.animeId)).toEqual([10]);
});

test("Kitsu's numbers come from its own rows; a title it has not loaded is taken over once it has", () => {
	const kitsu = service("kitsu", [{ id: 500, mal: 10 }]);
	const anilist = service("anilist", [
		{ id: 1, mal: 10 },
		{ id: 2, mal: 20 },
	]);
	const rules = [rule(2, { service: "anilist" }), rule(1, { service: "anilist" })];
	const first = carryOver(kitsu, [anilist], rules, "Romaji");
	expect(copies(first).map((entry) => entry.animeId)).toEqual([500]);
	kitsu.sqlite.run(
		"insert into anime (id, title, type, episodes, average_score, season, airing_status, stale_at, anilist_id) values (600, 'Later', 'TV', 1, 0, '', '', 'loaded', 2)",
	);
	// before the other copy, like its original: the first rule that covers a file wins
	expect(copies(carryOver(kitsu, [anilist], first.rules, "Romaji")).map((entry) => entry.animeId)).toEqual([600, 500]);
});

test("a rule saved without its service belongs to the one whose anime has its number and title", () => {
	const mal = service("myanimelist", [{ id: 5, title: "Right" }]);
	const anilist = service("anilist", [
		{ id: 5, title: "Other" },
		{ id: 6, title: "Renamed" },
	]);
	const tagged = withRuleService([rule(5, { title: "Right" }), rule(6, { title: "Old name" }), rule(7)], [anilist, mal], "kitsu");
	expect(tagged.map((entry) => entry.service)).toEqual(["myanimelist", "anilist", "kitsu"]);
});

test("rules and hand matches are left out where the title has fewer episodes", () => {
	// AniList counts the prologue of title 1
	const mal = service("myanimelist", [
		{ id: 10, episodes: 12 },
		{ id: 20, episodes: 8 },
	]);
	const anilist = service("anilist", [
		{ id: 1, mal: 10, episodes: 13 },
		{ id: 2, mal: 20, episodes: 3 },
		{ id: 3, mal: 30, episodes: 26 },
	]);
	saveFileMatches(
		anilist.db,
		[1, 2].map((id) => ({ path: `/${id}.mkv`, animeId: id, episode: 1 })),
	);
	const rules = [1, 2, 3].map((id) => rule(id, { service: "anilist" }));
	const first = carryOver(mal, [anilist], rules, "Romaji");
	expect(readFileMatches(mal.db).map((match) => match.path)).toEqual(["/2.mkv"]);
	load(mal, 30, 12);
	expect(copies(carryOver(mal, [anilist], first.rules, "Romaji")).map((entry) => entry.animeId)).toEqual([20]);
});

test("parts that share one number on MyAnimeList go on counting from the part before", () => {
	const mal = service("myanimelist", [{ id: 10, episodes: 0 }, { id: 20 }]);
	const anilist = service("anilist", [
		{ id: 1, mal: 10, episodes: 1 },
		{ id: 2, mal: 10, episodes: 11 },
		{ id: 3, mal: 20, episodes: 0 },
		{ id: 4, mal: 20, episodes: 12 },
	]);
	saveFileMatches(anilist.db, [{ path: "/2.mkv", animeId: 2, episode: 3 }]);
	const rules = [rule(1, { service: "anilist" }), rule(2, { service: "anilist", from: 2, to: 12, offset: -1 }), rule(4, { service: "anilist" })];
	const carried = carryOver(mal, [anilist], rules, "Romaji");
	expect(copies(carried).map((entry) => [entry.animeId, entry.from, entry.offset])).toEqual([
		[10, 1, 0],
		[10, 2, 0],
	]);
	expect(readFileMatches(mal.db)).toEqual([{ path: "/2.mkv", animeId: 10, episode: 4 }]);
});

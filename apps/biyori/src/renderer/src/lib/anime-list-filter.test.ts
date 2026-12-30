import { describe, expect, test } from "bun:test";
import { animeMatchesListFilter, appendFilterClauses, parseFilterQuery, serializeFilterQuery } from "./anime-list-filter";

const row = {
	title: "Frieren",
	genres: '["Adventure","Fantasy"]',
	tags: '["Isekai","Magic"]',
	score: 90,
	popularity: 20000,
	type: "TV",
	season: "Fall 2023",
	id: 154587,
	episodes: 28,
};

describe("animeMatchesListFilter", () => {
	test("country keeps any of the picked ones and hides the rest", () => {
		const from = (country: string | null) => ({ ...row, country });
		const filter = (value: string) => serializeFilterQuery({ freeText: "", clauses: [{ field: "country", op: "eq", value }] });
		expect(["JP", "CN", "KR"].map((code) => animeMatchesListFilter(from(code), filter("JP")))).toEqual([true, false, false]);
		expect(["JP", "CN", "KR"].map((code) => animeMatchesListFilter(from(code), filter("JP|KR")))).toEqual([true, false, true]);
	});

	test("a title without a known country is not hidden by the country filter", () => {
		expect(animeMatchesListFilter({ ...row, country: null }, "country:JP")).toBe(true);
	});

	test("score greater than", () => {
		expect(animeMatchesListFilter(row, "score:>30")).toBe(true);
		expect(animeMatchesListFilter(row, "score:>95")).toBe(false);
	});

	test("popular is true/false from all-time rank", () => {
		expect(animeMatchesListFilter({ ...row, popularRank: 12 }, "popular:true")).toBe(true);
		expect(animeMatchesListFilter({ ...row, popularRank: 12 }, "popular:false")).toBe(false);
		expect(animeMatchesListFilter({ ...row, popularRank: null }, "popular:true")).toBe(false);
		expect(animeMatchesListFilter({ ...row, popularRank: null }, "popular:false")).toBe(true);
		expect(animeMatchesListFilter({ ...row, popularRank: 1 }, "popularity:yes")).toBe(true);
	});

	test("genre comma is AND and pipe is OR", () => {
		expect(animeMatchesListFilter(row, "genre:Adventure,Fantasy")).toBe(true);
		expect(animeMatchesListFilter(row, "genre:Adventure,Comedy")).toBe(false);
		expect(animeMatchesListFilter(row, "genre:Comedy|Fantasy")).toBe(true);
		expect(animeMatchesListFilter(row, "genres:Adventure,Comedy|Fantasy")).toBe(true);
	});

	test("tags aliases and combinators", () => {
		expect(animeMatchesListFilter(row, "tags:isekai,magic")).toBe(true);
		expect(animeMatchesListFilter(row, "tag:isekai|mecha")).toBe(true);
		expect(animeMatchesListFilter(row, "tags:mecha")).toBe(false);
	});

	test("type pipe is OR", () => {
		expect(animeMatchesListFilter(row, "type:TV")).toBe(true);
		expect(animeMatchesListFilter(row, "type:Movie")).toBe(false);
		expect(animeMatchesListFilter(row, "type:TV|Movie")).toBe(true);
	});

	test("TV and TV short are separate types", () => {
		const short = { ...row, type: "TV short" };
		const filter = (value: string) => serializeFilterQuery({ freeText: "", clauses: [{ field: "type", op: "eq", value }] });
		expect(animeMatchesListFilter(short, filter("TV"))).toBe(false);
		expect(animeMatchesListFilter(row, filter("TV short"))).toBe(false);
		expect(animeMatchesListFilter(short, filter("TV short"))).toBe(true);
		expect(animeMatchesListFilter(short, filter("TV|TV short"))).toBe(true);
		expect(animeMatchesListFilter(short, "type:tvshort")).toBe(true);
	});

	test("unknown prefix stays title search, punctuation ignored", () => {
		expect(animeMatchesListFilter({ title: "Re:Zero" }, "re:zero")).toBe(true);
		expect(animeMatchesListFilter({ title: "Re:Zero" }, "rezero")).toBe(true);
		expect(animeMatchesListFilter({ title: "foo baz" }, "foo:bar")).toBe(false);
	});
});

describe("parseFilterQuery / serializeFilterQuery", () => {
	test("round-trips chips and free text", () => {
		const parsed = parseFilterQuery("score:>30 genre:Action,Comedy frieren");
		expect(parsed.freeText).toBe("frieren");
		expect(parsed.clauses).toEqual([
			{ field: "score", op: "gt", value: "30" },
			{ field: "genre", op: "eq", value: "Action,Comedy" },
		]);
		expect(serializeFilterQuery(parsed)).toBe("score:>30 genre:Action,Comedy frieren");
	});

	test("a value with spaces stays one value", () => {
		const query = { freeText: "frieren", clauses: [{ field: "genre" as const, op: "eq" as const, value: "Slice of Life,Drama" }] };
		expect(parseFilterQuery(serializeFilterQuery(query))).toEqual(query);
		expect(animeMatchesListFilter({ ...row, genres: '["Slice of Life","Drama"]' }, serializeFilterQuery(query))).toBe(true);
		expect(animeMatchesListFilter({ ...row, genres: '["Drama"]' }, serializeFilterQuery(query))).toBe(false);
	});

	test("keeps first clause per field", () => {
		expect(parseFilterQuery("genre:Action genre:Comedy tags:Isekai").clauses).toEqual([
			{ field: "genre", op: "eq", value: "Action" },
			{ field: "tags", op: "eq", value: "Isekai" },
		]);
	});

	test("tags alias canonicalizes on serialize", () => {
		expect(serializeFilterQuery(parseFilterQuery("tag:isekai"))).toBe("tags:isekai");
		expect(serializeFilterQuery(parseFilterQuery("popularity:true"))).toBe("popular:true");
	});

	test("appendFilterClauses keeps first pill per field", () => {
		expect(
			appendFilterClauses(
				[{ field: "genre", op: "eq", value: "Action" }],
				[
					{ field: "genre", op: "eq", value: "Comedy" },
					{ field: "tags", op: "eq", value: "Isekai" },
				],
			),
		).toEqual([
			{ field: "genre", op: "eq", value: "Action" },
			{ field: "tags", op: "eq", value: "Isekai" },
		]);
	});

	test("an empty clause waits for a pick: kept when saved, filters nothing", () => {
		expect(serializeFilterQuery({ freeText: "", clauses: [{ field: "genre", op: "eq", value: "" }] })).toBe("genre:");
		expect(parseFilterQuery("genre:").clauses).toEqual([{ field: "genre", op: "eq", value: "" }]);
		expect(animeMatchesListFilter(row, "genre: tags:")).toBe(true);
	});
});

import { expect, test } from "bun:test";
import { rankWithHistory } from "./search-rank";

const items = [1, 2, 3, 4, 5].map((id) => ({ id }));

test("history moves a show up a couple of places, not to the top", () => {
	expect(rankWithHistory(items, new Set([5])).map((item) => item.id)).toEqual([1, 2, 5, 3, 4]);
	expect(rankWithHistory(items, new Set([2])).map((item) => item.id)).toEqual([2, 1, 3, 4, 5]);
	expect(rankWithHistory(items, new Set()).map((item) => item.id)).toEqual([1, 2, 3, 4, 5]);
});

import { describe, expect, test } from "bun:test";
import { namesFrom } from "./match-core";

describe("namesFrom", () => {
	test("keeps raw names, dropping empties and exact duplicates", () => {
		expect(namesFrom("Re:Zero", ["Re:Zero", "", "Re:Zero kara"], "Foo; Foo")).toEqual(["Re:Zero", "Re:Zero kara", "Foo"]);
	});
});

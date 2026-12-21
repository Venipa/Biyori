import { expect, test } from "bun:test";
import { lastAppHrefWithTitle, rememberAppHref } from "./last-app-page";

test("adds the title id to the last app page and replaces an old one", () => {
	rememberAppHref("/app/anime-list?tab=watching&id=5&infoTab=list");
	expect(lastAppHrefWithTitle(203275, false)).toBe("/app/anime-list?tab=watching&id=203275");
	rememberAppHref("/app/now-playing");
	expect(lastAppHrefWithTitle(7, true)).toBe("/app/now-playing?id=7&type=manga");
});

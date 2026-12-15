import { expect, test } from "bun:test";
import type * as PageTree from "fumadocs-core/page-tree";
import { foldChapters } from "./chapters";

test("foldChapters puts each separator's pages in one folder and keeps pages before the first one", () => {
	const page = (name: string): PageTree.Item => ({ type: "page", name, url: `/docs/${name}` });
	const root: PageTree.Root = {
		name: "Docs",
		children: [page("intro"), { type: "separator", name: "Start" }, page("install"), page("home"), { type: "separator", name: "Build" }, page("build")],
	};
	expect(foldChapters(root).children).toEqual([
		page("intro"),
		{ type: "folder", name: "Start", children: [page("install"), page("home")] },
		{ type: "folder", name: "Build", children: [page("build")] },
	]);
});

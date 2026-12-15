import type * as PageTree from "fumadocs-core/page-tree";

export interface ChapterItem {
	name: string;
	url: string;
}

export interface Chapter {
	name: string;
	kanji: string;
	items: ChapterItem[];
}

/** Decoration only: always rendered next to the English chapter name. */
export const chapterKanji: Record<string, string> = { Start: "始", Home: "家", Library: "庫", Torrents: "配", "Settings & help": "設", Build: "作" };

export const normalizePath = (path: string) => path.split("#")[0].replace(/\/+$/, "") || "/";

/** Flattens the page tree into chapters; each `---Name---` separator in meta.json starts one. */
export function buildChapters(root: PageTree.Root): Chapter[] {
	const chapters: Chapter[] = [];
	const walk = (nodes: PageTree.Node[]) => {
		for (const node of nodes) {
			if (node.type === "separator") {
				const name = typeof node.name === "string" ? node.name : "Docs";
				chapters.push({ name, kanji: chapterKanji[name] ?? "", items: [] });
			} else if (node.type === "folder") {
				walk(node.children);
			} else if (node.type === "page" && !node.external) {
				if (chapters.length === 0) chapters.push({ name: "Docs", kanji: "", items: [] });
				chapters[chapters.length - 1].items.push({ name: typeof node.name === "string" ? node.name : node.url, url: node.url });
			}
		}
	};
	walk(root.children);
	return chapters;
}

export function findChapter(chapters: Chapter[], url: string): Chapter | undefined {
	const path = normalizePath(url);
	return chapters.find((chapter) => chapter.items.some((item) => normalizePath(item.url) === path));
}

/** Sidebar tree: every `---Name---` separator and the pages after it become one folder, so the chapter can fold. */
export function foldChapters(root: PageTree.Root): PageTree.Root {
	const children: PageTree.Node[] = [];
	let chapter: PageTree.Folder | undefined;
	for (const node of root.children) {
		if (node.type === "separator") {
			chapter = { type: "folder", name: node.name, children: [] };
			children.push(chapter);
		} else {
			(chapter?.children ?? children).push(node);
		}
	}
	return { ...root, children };
}

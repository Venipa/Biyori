"use client";

import { usePathname } from "fumadocs-core/framework";
import type * as PageTree from "fumadocs-core/page-tree";
import { useChapters } from "@/components/chapters";
import { chapterKanji, findChapter } from "@/lib/chapters";

/** Slot that hides the sidebar logo; client-side because slots are functions. */
export const HiddenTitle = () => null;

/** Sidebar chapter heading: kanji (decoration) beside the English name; red only while it is the current chapter. */
export function ChapterSeparator({ item }: { item: PageTree.Separator }) {
	const name = typeof item.name === "string" ? item.name : "";
	const kanji = chapterKanji[name];
	const current = findChapter(useChapters(), usePathname())?.name === name;
	return (
		<p className='bi-chapter' data-current={current ? "" : undefined}>
			{kanji ? <span aria-hidden>{kanji}</span> : null}
			{item.name}
		</p>
	);
}

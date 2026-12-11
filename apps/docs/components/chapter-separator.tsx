"use client";

import type * as PageTree from "fumadocs-core/page-tree";
import { chapterKanji } from "@/lib/chapters";

/** Slot that hides the sidebar logo; client-side because slots are functions. */
export const HiddenTitle = () => null;

/** Sidebar chapter heading: red kanji (decoration) beside the English name. */
export function ChapterSeparator({ item }: { item: PageTree.Separator }) {
	const name = typeof item.name === "string" ? item.name : "";
	const kanji = chapterKanji[name];
	return (
		<p className='bi-chapter'>
			{kanji ? <span aria-hidden>{kanji}</span> : null}
			{item.name}
		</p>
	);
}

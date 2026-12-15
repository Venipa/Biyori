"use client";

import { usePathname } from "fumadocs-core/framework";
import type * as PageTree from "fumadocs-core/page-tree";
import { SidebarFolder, SidebarFolderContent, SidebarFolderTrigger } from "fumadocs-ui/components/sidebar/base";
import type { ReactNode } from "react";
import { useChapters } from "@/components/chapters";
import { chapterKanji, findChapter } from "@/lib/chapters";

/** Slot that hides the sidebar logo; client-side because slots are functions. */
export const HiddenTitle = () => null;

/** One folding chapter: kanji (decoration) beside the English name; red and open only while it is the current chapter. */
export function SidebarChapter({ item, children }: { item: PageTree.Folder; children: ReactNode }) {
	const name = typeof item.name === "string" ? item.name : "";
	const kanji = chapterKanji[name];
	const current = findChapter(useChapters(), usePathname())?.name === name;
	return (
		// The key resets it on entering or leaving the chapter, so only the current one stays open.
		<SidebarFolder key={String(current)} active={current}>
			<SidebarFolderTrigger
				data-current={current ? "" : undefined}
				className='group flex w-full items-center gap-2 rounded-lg py-2 text-start font-semibold text-fd-muted-foreground transition-colors hover:text-fd-foreground focus-visible:outline-offset-[-2px] data-current:text-fd-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:opacity-60'>
				{kanji ? (
					<span aria-hidden className='bi-mincho w-4 text-[0.9375rem] font-normal opacity-60 group-data-current:text-shu group-data-current:opacity-100'>
						{kanji}
					</span>
				) : null}
				{item.name}
			</SidebarFolderTrigger>
			<SidebarFolderContent className='overflow-hidden data-[state=closed]:animate-fd-collapsible-up data-[state=open]:animate-fd-collapsible-down'>
				<div className='pb-2'>{children}</div>
			</SidebarFolderContent>
		</SidebarFolder>
	);
}

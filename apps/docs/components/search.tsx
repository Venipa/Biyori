"use client";
import { useDocsSearch } from "fumadocs-core/search/client";
import { staticClient } from "fumadocs-core/search/client/orama-static";
import {
	SearchDialog,
	SearchDialogClose,
	SearchDialogContent,
	SearchDialogFooter,
	SearchDialogHeader,
	SearchDialogIcon,
	SearchDialogInput,
	SearchDialogList,
	SearchDialogListItem,
	SearchDialogOverlay,
	type SearchItemType,
	type SharedProps,
} from "fumadocs-ui/components/dialog/search";
import { useI18n } from "fumadocs-ui/contexts/i18n";
import { useMemo } from "react";
import { useChapters } from "@/components/chapters";
import { type Chapter, findChapter } from "@/lib/chapters";

/** Groups results by docs chapter, in order of the best match, and notes which item opens each group. */
function groupByChapter(items: SearchItemType[] | null, chapters: Chapter[]) {
	if (!items) return { list: null, heads: new Map<string, Chapter | string>() };
	const groups = new Map<string, SearchItemType[]>();
	const byName = new Map<string, Chapter | string>();
	for (const item of items) {
		const chapter = item.type === "action" ? undefined : findChapter(chapters, item.url);
		const key = chapter?.name ?? "Other";
		byName.set(key, chapter ?? "Other");
		groups.set(key, [...(groups.get(key) ?? []), item]);
	}
	const heads = new Map<string, Chapter | string>();
	for (const [key, group] of groups) heads.set(group[0].id, byName.get(key) ?? key);
	return { list: [...groups.values()].flat(), heads };
}

export default function DefaultSearchDialog(props: SharedProps) {
	const { locale } = useI18n();
	const chapters = useChapters();
	const { search, setSearch, query } = useDocsSearch({
		client: staticClient({
			locale,
		}),
	});
	const { list, heads } = useMemo(() => groupByChapter(query.data !== "empty" ? (query.data as SearchItemType[] | null) : null, chapters), [query.data, chapters]);

	return (
		<SearchDialog search={search} onSearchChange={setSearch} isLoading={query.isLoading} {...props}>
			<SearchDialogOverlay />
			<SearchDialogContent className='bi-search'>
				<SearchDialogHeader>
					<SearchDialogIcon />
					<SearchDialogInput />
					<SearchDialogClose />
				</SearchDialogHeader>
				<SearchDialogList
					items={list}
					className='bi-search-list'
					Item={({ item, onClick }) => {
						const head = heads.get(item.id);
						return (
							<>
								{head ? (
									<div role='presentation' className='bi-chapter px-2.5 pt-3 pb-1'>
										{typeof head !== "string" && head.kanji ? <span aria-hidden>{head.kanji}</span> : null}
										{typeof head === "string" ? head : head.name}
									</div>
								) : null}
								<SearchDialogListItem item={item} onClick={onClick} />
							</>
						);
					}}
				/>
				<SearchDialogFooter className='flex gap-4 font-mono text-[11px] text-fd-muted-foreground'>
					<span>
						<kbd>↑↓</kbd> select
					</span>
					<span>
						<kbd>↵</kbd> open
					</span>
					<span>
						<kbd>esc</kbd> close
					</span>
				</SearchDialogFooter>
			</SearchDialogContent>
		</SearchDialog>
	);
}

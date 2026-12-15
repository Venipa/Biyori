"use client";

import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { ChevronRightIcon } from "lucide-react";
import { useChapters } from "@/components/chapters";
import { findChapter } from "@/lib/chapters";
import { docsRoute } from "@/lib/shared";

/** Docs, chapter, page; sits above the page title. */
export function Breadcrumb({ page }: { page: string }) {
	const chapter = findChapter(useChapters(), usePathname());
	return (
		<nav aria-label='Breadcrumb' className='flex min-w-0 items-center gap-1 text-sm text-fd-muted-foreground'>
			<Link href={docsRoute} className='transition-colors hover:text-fd-foreground'>
				Docs
			</Link>
			{chapter ? (
				<>
					<ChevronRightIcon aria-hidden className='size-3.5 shrink-0' />
					<span className='shrink-0 whitespace-nowrap'>
						{chapter.kanji ? (
							<span aria-hidden className='bi-mincho me-1 text-shu'>
								{chapter.kanji}
							</span>
						) : null}
						{chapter.name}
					</span>
				</>
			) : null}
			<ChevronRightIcon aria-hidden className='size-3.5 shrink-0' />
			<span aria-current='page' className='truncate font-medium text-fd-foreground'>
				{page}
			</span>
		</nav>
	);
}

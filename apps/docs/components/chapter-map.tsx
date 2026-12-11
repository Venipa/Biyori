import Link from "fumadocs-core/link";
import { useChapters } from "@/components/chapters";

/** Overview chapter map: one card per chapter, straight from meta.json via the chapter data the sidebar uses. */
export function ChapterMap() {
	const chapters = useChapters();
	return (
		<div className='not-prose my-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3'>
			{chapters.map((chapter) => (
				<div key={chapter.name} className='rounded-xl border bg-fd-card p-4'>
					<p className='bi-chapter' data-current=''>
						{chapter.kanji ? <span aria-hidden>{chapter.kanji}</span> : null}
						{chapter.name}
					</p>
					<ul className='mt-2 flex flex-col'>
						{chapter.items.map((item) => (
							<li key={item.url}>
								<Link href={item.url} className='block py-1 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground'>
									{item.name}
								</Link>
							</li>
						))}
					</ul>
				</div>
			))}
		</div>
	);
}

import { useTranslation } from "@biyori/translations/react";
import { ChevronLeftIcon } from "lucide-react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import type { AnimeInfoFrame } from "@/mainview/lib/anime-info-stack";
import { relationHistoryLabel } from "@/mainview/lib/relation-label";

const hoverExpand =
	"grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within/back:grid-rows-[1fr] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover/back:grid-rows-[1fr]";

/** Back chip: steps back through related titles, then leaves the page. Hovering lists the related-title history. */
export function AnimeInfoBackHistory({ history, onBackTo, onClose }: { history: AnimeInfoFrame[]; onBackTo: (index: number) => void; onClose: () => void }) {
	const { t } = useTranslation();
	const previous = history.at(-1);
	const label = previous ? previous.title?.trim() || t("anime.animeId", { id: previous.id }) : t("common.back");
	return (
		<div className='group/back relative z-30 flex max-w-56 flex-col items-start'>
			<Button
				type='button'
				variant='secondary'
				size='sm'
				aria-label={previous ? t("anime.backTo", { title: label }) : t("common.back")}
				className='max-w-full transition-transform duration-150 ease-out active:scale-[0.97]'
				onClick={() => (previous ? onBackTo(history.length - 1) : onClose())}>
				<ChevronLeftIcon />
				<span className='truncate'>{label}</span>
			</Button>
			{history.length > 0 ? (
				<div className={`absolute top-full left-0 w-56 ${hoverExpand}`}>
					<div className='min-h-0 overflow-hidden'>
						<ScrollArea className='mt-1 h-auto max-h-40 rounded-md border bg-popover/95 shadow-md' viewportClassName='h-auto max-h-40'>
							<ul className='flex flex-col gap-0.5 p-1'>
								{[...history].reverse().map((frame, offset) => {
									const index = history.length - 1 - offset;
									const relation = relationHistoryLabel(frame.viaRelation, frame.season);
									const title = frame.title?.trim() || t("anime.animeId", { id: frame.id });
									const season = frame.season;
									return (
										<li key={`${frame.id}-${index}`}>
											<button
												type='button'
												className='flex w-full items-center gap-2 rounded-sm px-1 py-1 text-left transition-transform duration-150 ease-out hover:bg-muted active:scale-[0.97]'
												onClick={() => onBackTo(index)}
												aria-label={t("anime.backTo", { title })}
												title={`${title}\n${season ? t("anime.seasonLine", { season }) : ""}`}>
												<span className='relative size-8 shrink-0 overflow-hidden rounded-sm bg-muted'>
													<AnimeCover id={frame.id} coverUrl={frame.coverUrl || undefined} alt='' className='size-full' />
												</span>
												<span className='min-w-0 flex-1'>
													<span className='block truncate text-xs font-medium'>{title}</span>
													{relation ? <span className='block truncate text-[0.625rem] text-muted-foreground'>{relation}</span> : null}
												</span>
											</button>
										</li>
									);
								})}
							</ul>
						</ScrollArea>
					</div>
				</div>
			) : null}
		</div>
	);
}

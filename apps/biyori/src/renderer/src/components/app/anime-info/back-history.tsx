import { useTranslation } from "@biyori/translations/react";
import { ChevronLeftIcon } from "lucide-react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import type { AnimeInfoFrame } from "@/mainview/lib/anime-info-stack";
import { relationHistoryLabel } from "@/mainview/lib/relation-label";

const hoverExpand =
	"grid grid-rows-[0fr] transition-[grid-template-rows] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-focus-within/back:grid-rows-[1fr] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover/back:grid-rows-[1fr]";

export function AnimeInfoBackHistory({ history, onBackTo }: { history: AnimeInfoFrame[]; onBackTo: (index: number) => void }) {
	const { t } = useTranslation();
	if (history.length === 0) {
		return null;
	}
	return (
		<div className='group/back absolute top-2 left-2 z-30 flex max-w-56 flex-col items-stretch'>
			<Button
				type='button'
				variant='secondary'
				size='icon-sm'
				aria-label={t("common.back")}
				className='transition-transform duration-150 ease-out active:scale-[0.97]'
				onClick={() => onBackTo(history.length - 1)}>
				<ChevronLeftIcon />
			</Button>
			<div className={hoverExpand}>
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
		</div>
	);
}

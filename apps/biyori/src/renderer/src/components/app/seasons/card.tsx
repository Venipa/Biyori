import { useTranslation } from "@biyori/translations/react";
import { PlusIcon } from "lucide-react";
import { memo } from "react";
import type { SeasonItem, SeasonSortBy, SeasonViewAs } from "@/lib/schemas/seasons";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { AnimeItemCommands } from "@/mainview/components/app/anime-info/item-commands";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@/mainview/components/ui/context-menu";
import { genreLabel } from "@/mainview/lib/anime-list-filter";
import { airingLineClass, airStamp, formatCommunityScore, imageFooterText } from "@/mainview/lib/season-view";
import { cn } from "@/mainview/lib/utils";
import type { ListStatus } from "@/shared/list";

const commandParts = {
	Item: ContextMenuItem,
	Sub: ContextMenuSub,
	SubTrigger: ContextMenuSubTrigger,
	SubContent: ContextMenuSubContent,
	Separator: ContextMenuSeparator,
	Shortcut: ContextMenuShortcut,
};

function startLabel(item: SeasonItem): string | null {
	const stamp = airStamp(item.startDate);
	return stamp ? `${stamp.month} ${stamp.day}` : null;
}

type SeasonCardProps = {
	item: SeasonItem;
	viewAs: SeasonViewAs;
	sortBy: SeasonSortBy;
	listStatus: ListStatus | null;
	onOpen: () => void;
	onAdd: () => void;
	adding: boolean;
};

// onOpen/onAdd are ignored: the grid passes closures that read the latest handlers from a ref
export const SeasonCard = memo(
	SeasonCardImpl,
	(a, b) => a.item === b.item && a.viewAs === b.viewAs && a.sortBy === b.sortBy && a.listStatus === b.listStatus && a.adding === b.adding,
);

function SeasonCardImpl(props: SeasonCardProps) {
	const { item, viewAs, sortBy, listStatus, onOpen, onAdd, adding } = props;
	const { t } = useTranslation();
	const airing = airingLineClass(item.status);
	const inList = listStatus != null;

	const meta = [
		startLabel(item),
		item.format || null,
		item.episodes > 0 ? t("seasons.epsShort", { count: item.episodes }) : null,
		item.averageScore > 0 ? formatCommunityScore(item.averageScore) : null,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<ContextMenu>
			<ContextMenuTrigger
				className={
					viewAs === "images"
						? "group relative aspect-2/3 w-full cursor-pointer overflow-hidden rounded-lg bg-muted text-left outline-none ring-1 ring-foreground/10 transition-shadow duration-150 hover:ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring"
						: "group relative flex h-[var(--season-tile,170px)] w-full cursor-pointer gap-3 overflow-hidden rounded-lg border bg-card p-3 text-left transition-colors duration-150 hover:bg-muted/40"
				}
				onClick={onOpen}>
				{viewAs === "images" ? (
					<>
						{/* same anatomy as the list's poster tile (anime-list/poster-tile.tsx): cover with the text on a bottom fade */}
						<AnimeCover id={item.id} coverUrl={item.coverUrl || undefined} alt='' className='size-full' lazy />
						{inList ? (
							<span className='absolute top-1.5 left-1.5 max-w-[calc(100%-0.75rem)] truncate rounded bg-black/55 px-1.5 py-0.5 text-[0.625rem] font-medium text-white backdrop-blur-sm'>
								{listStatusLabel(listStatus)}
							</span>
						) : null}
						<div className='pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-0.5 bg-linear-to-t from-black/88 from-30% via-black/55 via-70% to-transparent px-2 pt-8 pb-2.5'>
							<span aria-hidden className={cn("mb-1 h-[3px] w-6 rounded-full", airing)} />
							<span title={item.title} className='line-clamp-4 text-xs leading-[15px] font-semibold text-white'>
								{item.title}
							</span>
							<span className='max-w-full truncate text-[0.6875rem] leading-[15px] text-white/80 tabular-nums'>{imageFooterText(item, sortBy)}</span>
						</div>
					</>
				) : (
					<>
						{item.bannerUrl ? (
							<>
								<AnimeCover id={item.id} kind='banner' sourceUrl={item.bannerUrl} alt='' className='pointer-events-none absolute inset-0 size-full' lazy />
								<div
									aria-hidden
									className='pointer-events-none absolute inset-0 bg-linear-to-r from-card/85 via-card/92 to-card/95 transition-opacity duration-150 group-hover:opacity-90 motion-reduce:transition-none'
								/>
							</>
						) : null}
						<div className='relative z-10 aspect-2/3 w-[var(--season-poster,96px)] shrink-0 self-start overflow-hidden rounded-md bg-muted'>
							<AnimeCover id={item.id} coverUrl={item.coverUrl || undefined} alt='' className='size-full' lazy />
							<div className='absolute inset-x-0 bottom-1.5 flex justify-center px-1'>
								{inList ? (
									<span className='max-w-full truncate rounded-full bg-black/60 px-2 py-0.5 text-[0.6875rem] font-medium text-white backdrop-blur-sm'>
										{listStatusLabel(listStatus)}
									</span>
								) : (
									// hover-only so posters stay clean; not clickable while hidden
									<button
										type='button'
										disabled={adding}
										className='pointer-events-none flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[0.6875rem] font-medium text-white opacity-0 backdrop-blur-sm transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 hover:bg-black/75 focus-visible:pointer-events-auto focus-visible:opacity-100 disabled:opacity-50 motion-reduce:transition-none'
										onClick={(event) => {
											event.stopPropagation();
											onAdd();
										}}>
										<PlusIcon className='size-3' />
										{t("seasons.addToList")}
									</button>
								)}
							</div>
						</div>
						<span aria-hidden className={cn("relative z-10 h-[calc(var(--season-poster,96px)*1.5)] w-[3px] shrink-0 self-start rounded-full", airing)} />
						<div className='relative z-10 flex h-full min-w-0 flex-1 flex-col gap-1.5'>
							<span className='line-clamp-2 shrink-0 text-sm font-semibold' title={item.title}>
								{item.title}
							</span>
							<span className='shrink-0 truncate text-xs text-muted-foreground tabular-nums'>{meta}</span>
							{item.genres.length > 0 ? (
								<span className='flex shrink-0 gap-1 overflow-hidden'>
									{item.genres.slice(0, 4).map((genre) => (
										<span key={genre} className='shrink-0 rounded-full bg-muted/80 px-2 py-0.5 text-[0.6875rem] text-muted-foreground'>
											{genreLabel(genre)}
										</span>
									))}
								</span>
							) : null}
							{/* fills what's left and fades out instead of cutting mid-line */}
							{item.synopsis ? (
								<p className='min-h-0 flex-1 overflow-hidden text-xs text-muted-foreground mask-[linear-gradient(to_bottom,black_65%,transparent)]'>{item.synopsis}</p>
							) : null}
						</div>
					</>
				)}
			</ContextMenuTrigger>
			<ContextMenuContent className='min-w-56'>
				<AnimeItemCommands
					parts={commandParts}
					mode='discover'
					discover={{
						id: item.id,
						title: item.title,
						episodes: item.episodes,
						trailerId: item.trailerId,
						malId: item.malId,
						anilistId: item.anilistId,
						listStatus,
					}}
					onInformation={onOpen}
				/>
			</ContextMenuContent>
		</ContextMenu>
	);
}

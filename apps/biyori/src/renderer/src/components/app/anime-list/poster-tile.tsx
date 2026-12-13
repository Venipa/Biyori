import { useTranslation } from "@biyori/translations/react";
import { PlayIcon } from "lucide-react";
import { type KeyboardEvent, memo } from "react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { Button } from "@/mainview/components/ui/button";
import { formatTimeAgo } from "@/mainview/lib/format-date";
import { listProgressRatio } from "@/mainview/lib/list-progress";
import { airingLineClass } from "@/mainview/lib/season-view";
import { cn } from "@/mainview/lib/utils";

export const POSTER_TILE_WIDTHS = { s: 120, m: 136, l: 168, xl: 200 } as const;
export type PosterTileSize = keyof typeof POSTER_TILE_WIDTHS;
// the tile is the 2:3 cover; PosterWall rows add the 12px gap
export const posterRowHeight = (width: number): number => width * 1.5 + 12;

export type PosterTileRow = {
	id: number;
	title: string;
	coverUrl: string | null;
	airingStatus: string | null;
	episodes: number;
	episodesWatched: number;
	lastAiredEpisode: number | null;
	nextAiringAt: string | null;
	libraryEpisodes?: number[];
	availableEpisode?: number;
};

type PosterTileProps<T extends PosterTileRow> = {
	row: T;
	selected: boolean;
	playing: boolean;
	onOpen: (row: T) => void;
	onMenu: (row: T) => void;
	onHover: (row: T) => void;
	onPlay: (row: T) => void;
};

// handlers are ignored in the comparison: the list passes closures that read the latest state from a ref
function PosterTileImpl<T extends PosterTileRow>({ row, selected, playing, onOpen, onMenu, onHover, onPlay }: PosterTileProps<T>) {
	const { t } = useTranslation();
	const ratio = row.episodes > 0 ? listProgressRatio(row.episodesWatched, row.episodes) : 0;
	const nextAvailable = !!row.libraryEpisodes?.includes(row.episodesWatched + 1);
	// availableEpisode is the highest library episode; only the one right after progress is playable
	const ready = nextAvailable ? row.episodesWatched + 1 : 0;
	const progress = t("list.tileProgress", { watched: row.episodesWatched, total: row.episodes || "?" });

	function onKeyDown(event: KeyboardEvent): void {
		if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
			event.preventDefault();
			onOpen(row);
		}
	}

	return (
		<div
			role='button'
			tabIndex={0}
			data-state={selected ? "selected" : undefined}
			className={cn(
				"group relative aspect-2/3 w-full cursor-pointer overflow-hidden rounded-lg bg-muted text-left outline-none ring-1 ring-foreground/10 transition-shadow duration-150 hover:ring-foreground/25 focus-visible:ring-2 focus-visible:ring-ring",
				playing ? "ring-2 ring-primary" : "data-[state=selected]:ring-foreground/40",
			)}
			onClick={() => onOpen(row)}
			onKeyDown={onKeyDown}
			onContextMenu={() => onMenu(row)}
			onMouseEnter={() => onHover(row)}>
			<AnimeCover id={row.id} coverUrl={row.coverUrl || undefined} alt='' lazy className='size-full' />
			{row.nextAiringAt ? (
				<span
					className={cn(
						"absolute top-1.5 left-1.5 truncate rounded bg-black/55 px-1.5 py-0.5 text-[0.625rem] font-medium text-white backdrop-blur-sm",
						ready > 0 ? "max-w-[calc(100%-2.75rem)]" : "max-w-[calc(100%-0.75rem)]",
					)}>
					{t("list.tileNext", { episode: (row.lastAiredEpisode ?? 0) + 1, when: formatTimeAgo(row.nextAiringAt) })}
				</span>
			) : null}
			{ready > 0 ? (
				<Button
					type='button'
					size='icon-xs'
					variant='secondary'
					className='absolute top-1.5 right-1.5'
					aria-label={t("list.playNext")}
					onClick={(event) => {
						event.stopPropagation();
						onPlay(row);
					}}>
					<PlayIcon />
				</Button>
			) : null}
			<div className='pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-0.5 bg-linear-to-t from-black/88 from-30% via-black/55 via-70% to-transparent px-2 pt-8 pb-2.5'>
				<span aria-hidden className={cn("mb-1 h-[3px] w-6 rounded-full", airingLineClass(row.airingStatus ?? ""))} />
				<span title={row.title} className={cn("line-clamp-4 text-xs leading-[15px] font-semibold", nextAvailable ? "text-primary" : "text-white")}>
					{row.title}
				</span>
				<span className='max-w-full truncate text-[0.6875rem] leading-[15px] text-white/80 tabular-nums'>
					{ready > 0 ? `${progress} · ${t("list.tileReady", { episode: ready })}` : progress}
				</span>
			</div>
			{row.episodes > 0 ? (
				<div aria-hidden className='absolute inset-x-0 bottom-0 h-[3px] bg-black/40'>
					<div className='h-full bg-primary' style={{ width: `${Math.round(ratio * 100)}%` }} />
				</div>
			) : null}
		</div>
	);
}

export const AnimeListPosterTile = memo(PosterTileImpl, (a, b) => a.row === b.row && a.selected === b.selected && a.playing === b.playing) as typeof PosterTileImpl;

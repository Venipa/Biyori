import { useTranslation } from "@biyori/translations/react";
import { XIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { AnilistMediaCard } from "@/lib/schemas/anilist-media-card";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { AnimeSeriesInfo } from "@/mainview/components/app/anime-info/series-info";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { animeTypeLabel } from "@/mainview/lib/anime-list-filter";
import { formatSeasonLabel } from "@/mainview/lib/season-view";
import { trpc } from "@/mainview/trpc";

const EASE = [0.22, 1, 0.36, 1] as const;

export type PeekItem = { id: number; title: string; coverUrl?: string | null; card: AnilistMediaCard | null };

/** Details for a picker entry, pinned to the left edge of the folder sheet so the sheet reads as extended. Search results bring their card; list titles load their stored detail. */
export function SearchPeek({ item, disabled, onAssign, onClose }: { item: PeekItem; disabled: boolean; onAssign: () => void; onClose: () => void }) {
	const { t } = useTranslation();
	const reduce = useReducedMotion();
	const card = item.card;
	const detail = trpc.anime.byId.useQuery({ id: item.id }, { enabled: card == null, staleTime: 60_000 }).data;
	const season = card ? formatSeasonLabel(card.season, card.seasonYear) : (detail?.season ?? "");
	const type = card?.format ?? detail?.type ?? "";
	const meta = [type ? animeTypeLabel(type) : null, season || null].filter(Boolean).join(" · ");
	const anime = card
		? {
				title: card.title,
				titles: { ...card.titles, synonyms: [] },
				type: card.format,
				episodes: card.episodes,
				airingStatus: card.status,
				season,
				genres: card.genres,
				tags: card.tags,
				producers: card.producers,
				averageScore: card.averageScore,
				synopsis: card.synopsis,
			}
		: detail
			? {
					title: detail.title,
					titles: detail.titles,
					type: detail.type ?? "",
					episodes: detail.episodes,
					airingStatus: detail.airingStatus ?? "",
					season: detail.season ?? "",
					genres: detail.genres ?? [],
					tags: detail.tags ?? [],
					producers: detail.producers ?? [],
					averageScore: detail.averageScore ?? 0,
					synopsis: detail.synopsis ?? "",
					yourScore: detail.score,
				}
			: null;
	return (
		<motion.aside
			id='library-search-peek'
			data-slot='folder-peek'
			aria-label={item.title}
			className='absolute top-0 right-full bottom-0 flex w-72 max-w-[calc(100vw-30rem)] flex-col overflow-hidden rounded-l-xl border-r bg-popover text-sm ring-1 ring-foreground/10'
			initial={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
			animate={{ opacity: 1, x: 0 }}
			transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}>
			<div className='flex gap-3 p-4 pr-10'>
				<AnimeCover id={item.id} coverUrl={item.coverUrl ?? undefined} alt='' className='h-28 w-20 shrink-0 overflow-hidden rounded-md' />
				<div className='flex min-w-0 flex-col gap-1'>
					<p className='font-medium leading-snug select-text'>{item.title}</p>
					{meta ? <p className='text-xs text-muted-foreground'>{meta}</p> : null}
					{card ? <Badge variant='secondary'>{t("library.notOnList")}</Badge> : null}
				</div>
			</div>
			<Button type='button' variant='ghost' size='icon-sm' className='absolute top-2 right-2' aria-label={t("library.closeDetails")} onClick={onClose}>
				<XIcon />
			</Button>
			<ScrollArea gutter={false} className='min-h-0 flex-1' viewportClassName='px-4 pb-4'>
				{anime ? (
					<AnimeSeriesInfo compact anime={anime} />
				) : (
					<div className='flex flex-col gap-2'>
						<Skeleton className='h-4 w-24' />
						<Skeleton className='h-20 w-full' />
					</div>
				)}
			</ScrollArea>
			<div className='border-t p-3'>
				<Button type='button' className='w-full' disabled={disabled} onClick={onAssign}>
					{t("library.assign")}
				</Button>
			</div>
		</motion.aside>
	);
}

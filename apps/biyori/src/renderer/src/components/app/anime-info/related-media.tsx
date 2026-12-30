import { useTranslation } from "@biyori/translations/react";
import { BookOpenIcon } from "lucide-react";
import { useState } from "react";
import type { RelatedMedia } from "@/lib/schemas/related-media";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { TitleCardMenu } from "@/mainview/components/app/anime-info/title-card-menu";
import { FilterPillButton } from "@/mainview/components/ui/filter-pill-button";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import type { AnimeInfoFrame } from "@/mainview/lib/anime-info-stack";
import { relationLabel } from "@/mainview/lib/relation-label";
import { cn } from "@/mainview/lib/utils";

type RelatedMediaCardProps = {
	item: RelatedMedia;
	onOpen: () => void;
};

function RelatedMediaCard({ item, onOpen }: RelatedMediaCardProps) {
	const { t } = useTranslation();
	const meta = item.chapters != null && item.chapters > 0 ? t("anime.chapters", { format: item.format, chapters: item.chapters }) : item.format;
	const isBook = item.mediaType === "MANGA";
	return (
		<TitleCardMenu media={item} onOpen={onOpen}>
			<button
				type='button'
				title={t("anime.titleMeta", { title: item.title, meta })}
				className={cn(
					"flex w-full flex-col overflow-hidden rounded-md border bg-card text-left ring-1 ring-transparent",
					"transition-shadow duration-150 hover:ring-foreground/15",
				)}
				onClick={onOpen}>
				<div className='relative aspect-2/3 w-full bg-muted'>
					<AnimeCover id={item.id} coverUrl={item.coverUrl || undefined} alt={item.title} className='size-full' lazy />
					<span className='absolute inset-x-0 top-0 bg-black/65 px-1.5 py-0.5 text-center text-[0.625rem] font-medium text-white'>{relationLabel(item.relationType)}</span>
					{isBook ? (
						<span className='absolute right-1 bottom-1 flex items-center gap-0.5 rounded-sm bg-black/70 px-1 py-0.5 text-[0.625rem] font-medium text-white'>
							<BookOpenIcon className='size-3' aria-hidden />
							{item.format}
						</span>
					) : null}
				</div>
				<span className='line-clamp-2 px-1.5 pt-1.5 text-xs font-medium'>{item.title}</span>
				<span className='truncate px-1.5 pb-1.5 text-[0.625rem] text-muted-foreground'>{meta}</span>
			</button>
		</TitleCardMenu>
	);
}

export function RelatedMediaSection({ items, from }: { items: RelatedMedia[]; from: Pick<AnimeInfoFrame, "title" | "coverUrl" | "season"> }) {
	const animeInfo = useAnimeInfoNav();
	const { t } = useTranslation();
	const [relation, setRelation] = useState<string | null>(null);
	// one chip per relation, in AniList's order; chips only help when there is more than one kind
	const relations = [...new Set(items.map((item) => item.relationType))];
	const shown = relation ? items.filter((item) => item.relationType === relation) : items;
	if (items.length === 0) {
		return null;
	}
	return (
		<div className='flex flex-col gap-3' role='group' aria-label={t("anime.related")}>
			{relations.length > 1 ? (
				<div className='flex flex-wrap items-center gap-1.5'>
					{[null, ...relations].map((option) => {
						const active = relation === option;
						return (
							<FilterPillButton
								key={option ?? "all"}
								size='sm'
								aria-pressed={active}
								className={cn(active && "border-transparent bg-foreground text-background hover:bg-foreground/90")}
								onClick={() => setRelation(option)}>
								{option ? relationLabel(option) : t("anime.relationAll")}
								<span className='tabular-nums opacity-60'>{option ? items.filter((item) => item.relationType === option).length : items.length}</span>
							</FilterPillButton>
						);
					})}
				</div>
			) : null}
			{relation === "CHARACTER" ? <p className='text-xs text-muted-foreground'>{t("anime.relationCharacterHint")}</p> : null}
			<div className='grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3'>
				{shown.map((item) => (
					<RelatedMediaCard
						key={`${item.mediaType}-${item.id}-${item.relationType}`}
						item={item}
						onOpen={() => {
							animeInfo.push(
								{
									id: item.id,
									infoTab: "main",
									title: item.title,
									coverUrl: item.coverUrl,
									viaRelation: item.relationType,
									mediaType: item.mediaType === "MANGA" ? "MANGA" : undefined,
								},
								from,
							);
						}}
					/>
				))}
			</div>
		</div>
	);
}

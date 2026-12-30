import { useTranslation } from "@biyori/translations/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import type { StudioSort } from "@/lib/schemas/entity";
import { AnilistButton, ENTITY_QUERY, EntityFrame, useEntityPlace } from "@/mainview/components/app/entity/frame";
import { byYear, PagedList, Posters, posterSkeleton, SortBar } from "@/mainview/components/app/entity/parts";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { trpc } from "@/mainview/trpc";

export function StudioPage({ id }: { id: number }) {
	const { t } = useTranslation();
	const linkName = useRouterState({ select: (state) => state.location.state.entityName });
	const { view, change, viewportRef, setReady } = useEntityPlace("studio", id);
	const { onList, producer } = view;
	const sorts: { value: StudioSort; label: string }[] = [
		{ value: "newest", label: t("community.sortNewest") },
		{ value: "popular", label: t("community.sortPopular") },
		{ value: "score", label: t("community.sortScore") },
	];
	const sort = sorts.find((item) => item.value === view.sort)?.value ?? "newest";
	const query = trpc.entity.studio.useInfiniteQuery(
		{ id, sort, onList, producer },
		// this page is keyed by studio, so the kept data is always this studio's
		{ ...ENTITY_QUERY, placeholderData: (previous) => previous, initialCursor: 1, getNextPageParam: (last) => (last.hasNextPage ? last.page + 1 : undefined) },
	);
	const studio = query.data?.pages[0]?.studio;
	const items = [...new Map(query.data?.pages.flatMap((page) => page.items).map((media) => [media.id, media])).values()];
	useEffect(() => setReady(!!query.data), [query.data, setReady]);
	return (
		<EntityFrame
			short
			column={
				<div className='flex w-full flex-col items-start gap-2'>
					{studio ? (
						<p className='text-xs text-muted-foreground'>{t(studio.isAnimationStudio ? "community.animationStudio" : "community.producer")}</p>
					) : query.error ? null : (
						<Skeleton className='h-4 w-24' />
					)}
					<h1 className='text-2xl font-bold tracking-tight wrap-anywhere select-text'>{studio?.name ?? linkName}</h1>
					{studio ? <AnilistButton url={studio.siteUrl} /> : null}
				</div>
			}>
			<SortBar
				sorts={sorts}
				sort={sort}
				onSort={(next) => change({ sort: next })}
				checks={[
					{ label: t("community.onMyList"), checked: onList, onChange: (checked) => change({ onList: checked }) },
					{ label: t("community.alsoProducer"), checked: producer, onChange: (checked) => change({ producer: checked }) },
				]}
			/>
			<div className='min-h-0 flex-1'>
				<ScrollArea viewportRef={viewportRef} gutter={false}>
					<div className='p-4'>
						<PagedList query={query} empty={items.length === 0} skeleton={posterSkeleton}>
							{/* years only mean something in date order; the kept list of another sort has none */}
							{sort === "newest" && !query.isPlaceholderData ? (
								<div className='flex flex-col divide-y'>
									{byYear(items, (media) => media.year).map(([year, titles]) => (
										<section key={year ?? "announced"} className='flex gap-4 py-3 first:pt-0 @max-[44rem]/entity:flex-col @max-[44rem]/entity:gap-2'>
											<h2 className='w-20 shrink-0 text-sm font-semibold tabular-nums'>{year ?? t("community.announced")}</h2>
											<div className='min-w-0 flex-1'>
												<Posters items={titles} />
											</div>
										</section>
									))}
								</div>
							) : (
								<Posters items={items} />
							)}
						</PagedList>
					</div>
				</ScrollArea>
			</div>
		</EntityFrame>
	);
}

import { useTranslation } from "@biyori/translations/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { type CreditSort, type CreditTab, mergeCredits, type Person } from "@/lib/schemas/entity";
import { LoadError } from "@/mainview/components/app/anime-info/community/comments";
import { ENTITY_QUERY, EntityFrame, formatEntityDate, Profile, useEntityPlace } from "@/mainview/components/app/entity/frame";
import { byYear, CreditCards, creditSkeleton, PagedList, SortBar } from "@/mainview/components/app/entity/parts";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/mainview/components/ui/tabs";
import { trpc } from "@/mainview/trpc";

const TAB_KEY = { voice: "community.voiceRoles", staff: "community.staffWork" } as const;

export function PersonPage({ id }: { id: number }) {
	const { t } = useTranslation();
	const linkName = useRouterState({ select: (state) => state.location.state.entityName });
	const place = useEntityPlace("person", id);
	const query = trpc.entity.person.useQuery({ id }, ENTITY_QUERY);
	const person = query.data;
	const tabs: CreditTab[] = person ? [...(person.hasVoiceRoles ? (["voice"] as const) : []), ...(person.hasStaffWork ? (["staff"] as const) : [])] : [];
	const tab = tabs.find((item) => item === place.view.tab) ?? tabs[0];

	const facts = (data: Person) => [
		data.age != null && !data.died && { label: t("community.age"), value: data.age },
		data.born && { label: t("community.birthday"), value: formatEntityDate(data.born) },
		data.died && { label: t("community.died"), value: formatEntityDate(data.died) },
		data.homeTown !== "" && { label: t("community.from"), value: data.homeTown },
		data.yearsActive.length > 0 && {
			label: t(data.yearsActive.length > 1 ? "community.active" : "community.activeSince"),
			value: data.yearsActive.join("–"),
		},
		data.bloodType !== "" && { label: t("community.bloodType"), value: data.bloodType },
	];

	return (
		<EntityFrame
			column={
				<Profile
					name={person?.name ?? linkName ?? ""}
					failed={!!query.error}
					loaded={person ? { ...person, line: person.occupations.join(", "), facts: facts(person) } : undefined}
				/>
			}>
			{!person ? (
				<div className='p-4'>{query.error ? <LoadError error={query.error} onRetry={() => void query.refetch()} /> : creditSkeleton}</div>
			) : !tab ? (
				<p className='p-4 text-sm text-muted-foreground'>{t("community.noTitles")}</p>
			) : (
				<Tabs value={tab} onValueChange={(value) => place.change({ tab: value as CreditTab })} className='min-h-0 flex-1 gap-0'>
					<div className='shrink-0 px-4 pt-2'>
						<TabsList>
							{tabs.map((item) => (
								<TabsTrigger key={item} value={item}>
									{t(TAB_KEY[item])}
								</TabsTrigger>
							))}
						</TabsList>
					</div>
					<TabsContent value={tab} keepMounted={false} className='flex min-h-0 flex-col'>
						<Credits key={tab} id={id} tab={tab} place={place} />
					</TabsContent>
				</Tabs>
			)}
		</EntityFrame>
	);
}

function Credits({ id, tab, place }: { id: number; tab: CreditTab; place: ReturnType<typeof useEntityPlace> }) {
	const { t } = useTranslation();
	const { view, change, viewportRef, setReady } = place;
	const sorts: { value: CreditSort; label: string }[] = [
		{ value: "newest", label: t("community.sortNewest") },
		{ value: "popular", label: t("community.sortPopularTitle") },
		...(tab === "voice" ? [{ value: "favourites", label: t("community.sortFavouriteCharacter") } as const] : []),
	];
	const sort = sorts.find((item) => item.value === view.sort)?.value ?? "newest";
	const query = trpc.entity.credits.useInfiniteQuery(
		{ id, tab, sort, onList: view.onList },
		// keyed by person and tab, so the kept data is always of the same list
		{ ...ENTITY_QUERY, placeholderData: (previous) => previous, initialCursor: 1, getNextPageParam: (last) => (last.hasNextPage ? last.page + 1 : undefined) },
	);
	const items = mergeCredits(query.data?.pages.flatMap((page) => page.items) ?? []);
	useEffect(() => setReady(!!query.data), [query.data, setReady]);
	return (
		<>
			<SortBar
				sorts={sorts}
				sort={sort}
				onSort={(next) => change({ sort: next })}
				checks={[{ label: t("community.onMyList"), checked: view.onList, onChange: (checked) => change({ onList: checked }) }]}
			/>
			<div className='min-h-0 flex-1'>
				<ScrollArea viewportRef={viewportRef} gutter={false}>
					<div className='p-4'>
						<PagedList query={query} empty={items.length === 0} skeleton={creditSkeleton}>
							{sort === "newest" && !query.isPlaceholderData ? (
								byYear(items, (credit) => credit.media.year).map(([year, credits]) => (
									<section key={year ?? "announced"} className='flex flex-col gap-2'>
										<h2 className='text-sm font-semibold tabular-nums'>{year ?? t("community.announced")}</h2>
										<CreditCards items={credits} />
									</section>
								))
							) : (
								<CreditCards items={items} />
							)}
						</PagedList>
					</div>
				</ScrollArea>
			</div>
		</>
	);
}

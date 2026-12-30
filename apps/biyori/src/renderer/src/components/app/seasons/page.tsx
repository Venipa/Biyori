import { useTranslation } from "@biyori/translations/react";
import { useSearch } from "@tanstack/react-router";
import {
	ArrowUpDownIcon,
	CalendarDaysIcon,
	ChevronDownIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CircleAlertIcon,
	FilterIcon,
	LayoutGridIcon,
	LayoutListIcon,
	ListIcon,
	RefreshCwIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { pickTitle } from "@/lib/anime-titles";
import type { AnilistSeasonName, SeasonGroupBy, SeasonItem, SeasonSortBy, SeasonViewAs } from "@/lib/schemas/seasons";
import { useListClauses } from "@/mainview/components/app/anime-list/clause-filter";
import { ListFilterChips, ListFilterMenu } from "@/mainview/components/app/anime-list/filter-bar";
import { SeasonGridSkeleton } from "@/mainview/components/app/seasons/grid-skeleton";
import { SeasonVirtualGrid } from "@/mainview/components/app/seasons/virtual-grid";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { PlaceholderView } from "@/mainview/components/app/shared/placeholder-view";
import { ListFilterInput } from "@/mainview/components/app/shell/title-search";
import { Button } from "@/mainview/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/mainview/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/mainview/components/ui/popover";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Spinner } from "@/mainview/components/ui/spinner";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { animeMatchesListFilter } from "@/mainview/lib/anime-list-filter";
import { formatTimeAgo } from "@/mainview/lib/format-date";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { useListFilterText } from "@/mainview/lib/list-filter";
import { formatSeasonLabel, groupSeasonItems, matchesSeasonFacet, SEASON_FACETS, type SeasonFacet, seasonStrip, shiftSeason, sortSeasonItems } from "@/mainview/lib/season-view";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { ListStatus } from "@/shared/list";
import { listStatusSchema } from "@/shared/list";

const seasons = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;

type SeasonLocalPrefs = {
	season?: AnilistSeasonName;
	seasonYear?: number;
	groupBy?: SeasonGroupBy;
	sortBy?: SeasonSortBy;
	viewAs?: SeasonViewAs;
};

function currentSeason(): {
	season: AnilistSeasonName;
	seasonYear: number;
} {
	const now = new Date();
	const month = now.getMonth();
	const year = now.getFullYear();
	if (month <= 2) {
		return { season: "WINTER", seasonYear: year };
	}
	if (month <= 5) {
		return { season: "SPRING", seasonYear: year };
	}
	if (month <= 8) {
		return { season: "SUMMER", seasonYear: year };
	}
	return { season: "FALL", seasonYear: year };
}

export function SeasonsPage() {
	const { t } = useTranslation();
	const fallback = useMemo(() => currentSeason(), []);
	const settingsQuery = trpc.settings.get.useQuery();
	const utils = trpc.useUtils();
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const [local, setLocal] = useState<SeasonLocalPrefs>({});
	const [refreshing, setRefreshing] = useState(false);
	const [showAdult, setShowAdult] = useState(false);
	const [facet, setFacet] = useState<SeasonFacet>("all");
	const clauseProps = useListClauses();
	const listFilter = useListFilterText();
	const animeInfo = useAnimeInfoNav();
	const settings = settingsQuery.data;
	const search = useSearch({ from: "/app/seasons" });
	// a season link replaces the season picked on the page before
	useEffect(() => {
		if (search.season && search.year) {
			setLocal((prefs) => ({ ...prefs, season: undefined, seasonYear: undefined }));
		}
	}, [search.season, search.year]);

	const season = local.season ?? search.season ?? settings?.seasonsLastSeason ?? fallback.season;
	const seasonYear = local.seasonYear ?? (search.season ? search.year : undefined) ?? settings?.seasonsLastYear ?? fallback.seasonYear;
	const groupBy = local.groupBy ?? settings?.seasonsGroupBy ?? "airing";
	const sortBy = local.sortBy ?? settings?.seasonsSortBy ?? "date";
	const viewAs = local.viewAs ?? settings?.seasonsViewAs ?? "tiles";
	const ready = !settingsQuery.isLoading;

	const query = trpc.anilist.season.useQuery({ season, seasonYear, forceRefresh: false }, { enabled: ready });
	const idsQuery = trpc.anime.listed.useQuery(undefined, { enabled: ready });
	const localById = useMemo(() => {
		const map = new Map<number, ListStatus>();
		for (const row of idsQuery.data ?? []) {
			const status = listStatusSchema.safeParse(row.status);
			if (!status.success) {
				continue;
			}
			map.set(row.id, status.data);
		}
		return map;
	}, [idsQuery.data]);
	const inListIds = useMemo(() => new Set(localById.keys()), [localById]);

	const addFromSearch = trpc.anilist.addFromSearch.useMutation({
		onSuccess: (_data, variables) => {
			void invalidateAnimeQueries(utils, "added", variables.mediaId);
		},
	});

	function openSeasonInfo(item: SeasonItem) {
		animeInfo.open({ id: item.id, infoTab: "main" });
	}

	async function refreshSeason() {
		setRefreshing(true);
		try {
			const data = await utils.anilist.season.fetch({
				season,
				seasonYear,
				forceRefresh: true,
			});
			utils.anilist.season.setData({ season, seasonYear, forceRefresh: false }, data);
		} finally {
			setRefreshing(false);
		}
	}

	// biome-ignore lint/correctness/useExhaustiveDependencies: refreshSeason is a render function; F5 should not resubscribe every render
	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "F5") {
				event.preventDefault();
				void refreshSeason();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	function persistPrefs(next: SeasonLocalPrefs) {
		const merged = { ...local, ...next };
		setLocal(merged);
		if (!settings) {
			return;
		}
		void setSettings.mutateAsync({
			seasonsGroupBy: merged.groupBy ?? groupBy,
			seasonsSortBy: merged.sortBy ?? sortBy,
			seasonsViewAs: merged.viewAs ?? viewAs,
			seasonsLastSeason: merged.season ?? season,
			seasonsLastYear: merged.seasonYear ?? seasonYear,
		});
	}

	const matched = useMemo(() => {
		// titles re-picked locally so a title-language change needs no season refetch
		const raw = (query.data?.items ?? []).map((item) => ({ ...item, title: pickTitle(item.titles, settings?.titleLanguage) }));
		return raw.filter((item) => {
			if (item.isAdult !== showAdult) {
				return false;
			}
			return animeMatchesListFilter(
				{
					title: item.title ?? "",
					type: item.format ?? "",
					country: item.country,
					season: formatSeasonLabel(item.season, item.seasonYear),
					id: item.id,
					episodes: item.episodes,
					score: item.averageScore,
					popularRank: item.popularRank,
					genres: (item.genres ?? []).join(", "),
					tags: (item.tags ?? []).join(", "),
				},
				listFilter,
			);
		});
	}, [query.data?.items, listFilter, showAdult, settings?.titleLanguage]);
	const filtered = useMemo(() => (facet === "all" ? matched : matched.filter((item) => matchesSeasonFacet(item, facet, inListIds))), [matched, facet, inListIds]);
	const facetTabs = useMemo(
		() => SEASON_FACETS.map((id) => ({ id, label: `${t(`seasons.facet.${id}`)} ${matched.filter((item) => matchesSeasonFacet(item, id, inListIds)).length}` })),
		[matched, inListIds, t],
	);

	const groups = useMemo(() => {
		const sorted = sortSeasonItems(filtered, sortBy);
		return groupSeasonItems({
			items: sorted,
			groupBy,
			inListIds,
		});
	}, [filtered, sortBy, groupBy, inListIds]);

	const seasonLabels = {
		WINTER: t("seasons.winter"),
		SPRING: t("seasons.spring"),
		SUMMER: t("seasons.summer"),
		FALL: t("seasons.fall"),
	} as const;
	const groupLabels = {
		airing: t("seasons.airingStatus"),
		list: t("seasons.listStatus"),
		type: t("seasons.type"),
		date: t("seasons.releaseDate"),
	} as const;
	const sortLabels = {
		date: t("seasons.airingDate"),
		episodes: t("seasons.episodes"),
		popularity: t("seasons.popularity"),
		score: t("seasons.score"),
		title: t("seasons.title"),
	} as const;
	const viewLabels = {
		tiles: t("seasons.tiles"),
		images: t("seasons.images"),
		guide: t("seasons.guide"),
	} as const;
	const busy = query.isFetching || refreshing;
	const fetchedAt = query.data?.fetchedAt ?? null;
	const ViewIcon = viewAs === "images" ? LayoutGridIcon : viewAs === "tiles" ? LayoutListIcon : ListIcon;

	return (
		<div className='flex h-full min-h-0 flex-col'>
			<div className='flex shrink-0 flex-col gap-1.5 border-b bg-card px-3 py-1.5'>
				<div className='flex min-w-0 items-center gap-1'>
					<Button
						type='button'
						size='icon-sm'
						variant='ghost'
						aria-label={t("seasons.previousSeason")}
						onClick={() => {
							persistPrefs(shiftSeason(season, seasonYear, -1));
						}}>
						<ChevronLeftIcon />
					</Button>
					<nav aria-label={t("seasons.pickSeason")} className='flex min-w-0 gap-0.5 overflow-hidden'>
						{seasonStrip(season, seasonYear, 1).map((item) => {
							const current = item.season === season && item.seasonYear === seasonYear;
							return (
								<Button
									key={`${item.season}-${item.seasonYear}`}
									type='button'
									size='sm'
									variant={current ? "secondary" : "ghost"}
									aria-current={current ? "true" : undefined}
									className={cn("shrink-0 tabular-nums", !current && "text-muted-foreground")}
									onClick={() => {
										persistPrefs(item);
									}}>
									{seasonLabels[item.season]} {item.seasonYear}
								</Button>
							);
						})}
					</nav>
					<Button
						type='button'
						size='icon-sm'
						variant='ghost'
						aria-label={t("seasons.nextSeason")}
						onClick={() => {
							persistPrefs(shiftSeason(season, seasonYear, 1));
						}}>
						<ChevronRightIcon />
					</Button>
					<SeasonPicker
						season={season}
						seasonYear={seasonYear}
						labels={seasonLabels}
						onPick={(next) => {
							persistPrefs(next);
						}}
					/>
					<span className='flex-1' />
					<ListFilterInput placeholder={t("shell.filterThisSeason")} collapsible />
					<ListFilterMenu {...clauseProps}>
						<Button type='button' variant='ghost' size={clauseProps.clauses.length > 0 ? "sm" : "icon-sm"} aria-label={t("list.filter")} title={t("list.filter")}>
							<FilterIcon />
							{clauseProps.clauses.length > 0 ? <span className='tabular-nums text-muted-foreground'>{clauseProps.clauses.length}</span> : null}
						</Button>
					</ListFilterMenu>
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<Button
									type='button'
									size='icon-sm'
									variant='ghost'
									aria-label={`${t("seasons.sort")}: ${sortLabels[sortBy]}`}
									title={`${t("seasons.sort")}: ${sortLabels[sortBy]}`}
								/>
							}>
							<ArrowUpDownIcon />
						</DropdownMenuTrigger>
						<DropdownMenuContent align='end'>
							<DropdownMenuRadioGroup
								value={sortBy}
								onValueChange={(value) => {
									if (typeof value === "string" && value in sortLabels) {
										persistPrefs({ sortBy: value as SeasonSortBy });
									}
								}}>
								{(Object.keys(sortLabels) as SeasonSortBy[]).map((value) => (
									<DropdownMenuRadioItem key={value} value={value}>
										{sortLabels[value]}
									</DropdownMenuRadioItem>
								))}
							</DropdownMenuRadioGroup>
						</DropdownMenuContent>
					</DropdownMenu>
					<DropdownMenu>
						<DropdownMenuTrigger render={<Button type='button' variant='ghost' aria-label={t("seasons.view")} />}>
							<ViewIcon />
							<ChevronDownIcon className='-ml-0.5 size-3' />
						</DropdownMenuTrigger>
						<DropdownMenuContent align='end' className='min-w-44'>
							<DropdownMenuGroup>
								<DropdownMenuLabel>{t("seasons.view")}</DropdownMenuLabel>
								<DropdownMenuRadioGroup
									value={viewAs}
									onValueChange={(value) => {
										if (typeof value === "string" && value in viewLabels) {
											persistPrefs({ viewAs: value as SeasonViewAs });
										}
									}}>
									{(Object.keys(viewLabels) as SeasonViewAs[]).map((value) => (
										<DropdownMenuRadioItem key={value} value={value}>
											{viewLabels[value]}
										</DropdownMenuRadioItem>
									))}
								</DropdownMenuRadioGroup>
							</DropdownMenuGroup>
							<DropdownMenuSeparator />
							<DropdownMenuGroup>
								<DropdownMenuLabel>{t("seasons.group")}</DropdownMenuLabel>
								<DropdownMenuRadioGroup
									value={groupBy}
									onValueChange={(value) => {
										if (typeof value === "string" && value in groupLabels) {
											persistPrefs({ groupBy: value as SeasonGroupBy });
										}
									}}>
									{(Object.keys(groupLabels) as SeasonGroupBy[]).map((value) => (
										<DropdownMenuRadioItem key={value} value={value}>
											{groupLabels[value]}
										</DropdownMenuRadioItem>
									))}
								</DropdownMenuRadioGroup>
							</DropdownMenuGroup>
							<DropdownMenuSeparator />
							<DropdownMenuCheckboxItem checked={showAdult} onCheckedChange={(checked) => setShowAdult(checked === true)}>
								{t("seasons.showAdult")}
							</DropdownMenuCheckboxItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
				<div className='flex min-w-0 flex-wrap items-center gap-1'>
					<div className='mr-1 rounded-lg border border-border/60 p-0.5'>
						<CategoryNav
							items={facetTabs}
							value={facet}
							onValueChange={(id) => setFacet(id as SeasonFacet)}
							aria-label={t("seasons.facet.label")}
							layoutId='season-facets'
							arrows={false}
							compact
						/>
					</div>
					{clauseProps.clauses.length > 0 ? <ListFilterChips {...clauseProps} /> : null}
					<span className='flex-1' />
					{fetchedAt ? <span className='shrink-0 text-xs text-muted-foreground'>{t("seasons.updatedAgo", { when: formatTimeAgo(fetchedAt) })}</span> : null}
					<Button
						type='button'
						size='icon-sm'
						variant='ghost'
						aria-label={t("seasons.refreshSeason")}
						title={t("seasons.refreshSeason")}
						disabled={busy}
						onClick={() => {
							void refreshSeason();
						}}>
						{busy ? <Spinner size='sm' /> : <RefreshCwIcon />}
					</Button>
				</div>
			</div>
			<div className='min-h-0 flex-1'>
				<ScrollArea gutter={false} className='h-full'>
					{!ready || (query.isPending && !query.data) ? <SeasonGridSkeleton viewAs={viewAs} /> : null}
					{query.error ? <PlaceholderView icon={CircleAlertIcon} title={t("seasons.couldNotLoad")} description={query.error.message} /> : null}
					{query.data && (query.data.items?.length ?? 0) === 0 ? (
						<PlaceholderView icon={CalendarDaysIcon} title={t("seasons.noTitles")} description={t("seasons.nothingListed")} />
					) : null}
					{query.data && (query.data.items?.length ?? 0) > 0 && filtered.length === 0 ? (
						<PlaceholderView icon={FilterIcon} title={t("seasons.noMatches")} description={t("seasons.nothingMatched")} />
					) : null}
					{groups.length > 0 ? (
						<SeasonVirtualGrid
							groups={groups}
							viewAs={viewAs}
							sortBy={sortBy}
							localById={localById}
							onOpen={openSeasonInfo}
							onAdd={(item) => {
								void addFromSearch.mutateAsync({ mediaId: item.id });
							}}
							adding={addFromSearch.isPending}
						/>
					) : null}
				</ScrollArea>
			</div>
		</div>
	);
}

/** Reaches any season beyond the strip: a year stepper over the four seasons. */
function SeasonPicker({
	season,
	seasonYear,
	labels,
	onPick,
}: {
	season: AnilistSeasonName;
	seasonYear: number;
	labels: Record<AnilistSeasonName, string>;
	onPick: (next: { season: AnilistSeasonName; seasonYear: number }) => void;
}) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [year, setYear] = useState(seasonYear);
	return (
		<Popover
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (next) {
					setYear(seasonYear);
				}
			}}>
			<PopoverTrigger render={<Button type='button' size='icon-sm' variant='ghost' aria-label={t("seasons.anySeason")} title={t("seasons.anySeason")} />}>
				<ChevronDownIcon />
			</PopoverTrigger>
			<PopoverContent className='flex w-64 flex-col gap-2 p-2'>
				<div className='flex items-center justify-between'>
					<Button type='button' size='icon-sm' variant='ghost' aria-label={t("seasons.previousYear")} disabled={year <= 1940} onClick={() => setYear(year - 1)}>
						<ChevronLeftIcon />
					</Button>
					<span className='text-sm font-semibold tabular-nums'>{year}</span>
					<Button type='button' size='icon-sm' variant='ghost' aria-label={t("seasons.nextYear")} disabled={year >= 2100} onClick={() => setYear(year + 1)}>
						<ChevronRightIcon />
					</Button>
				</div>
				<div className='grid grid-cols-4 gap-1'>
					{seasons.map((item) => (
						<Button
							key={item}
							type='button'
							size='sm'
							variant={item === season && year === seasonYear ? "default" : "ghost"}
							onClick={() => {
								onPick({ season: item, seasonYear: year });
								setOpen(false);
							}}>
							{labels[item]}
						</Button>
					))}
				</div>
			</PopoverContent>
		</Popover>
	);
}

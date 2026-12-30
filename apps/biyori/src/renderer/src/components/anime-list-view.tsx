import { log } from "@biyori/logger";
import { t, useTranslation } from "@biyori/translations/react";
import { getRouteApi } from "@tanstack/react-router";
import { type ColumnDef, flexRender, getCoreRowModel, getFilteredRowModel, getSortedRowModel, type SortingState } from "@tanstack/react-table";
import type { inferRouterOutputs } from "@trpc/server";
import { ArrowUpDownIcon, ChevronDownIcon, CircleAlertIcon, FilterIcon, LayoutGridIcon, ListIcon, PlayIcon, Rows3Icon } from "lucide-react";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { AiringStatusMark } from "@/components/app/anime/airing-status";
import { desktopRpc } from "@/desktop-rpc";
import { formatScore } from "@/lib/anilist-score";
import { shownFolder } from "@/lib/episode-files";
import type { AnimeListViewAs } from "@/lib/schemas/app-settings";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { AnimeListProgress, AnimeListProgressLegend } from "@/mainview/components/app/anime/list-progress";
import { AnimeItemCommands } from "@/mainview/components/app/anime-info/item-commands";
import { ListClauseChips, useListClauses } from "@/mainview/components/app/anime-list/clause-filter";
import { ListFilterMenu } from "@/mainview/components/app/anime-list/filter-bar";
import { AnimeListPosterTile, POSTER_TILE_WIDTHS, type PosterTileSize, posterRowHeight } from "@/mainview/components/app/anime-list/poster-tile";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { DataTable, resizableTableOptions } from "@/mainview/components/app/shared/data-table";
import { PlaceholderView } from "@/mainview/components/app/shared/placeholder-view";
import { PosterWall } from "@/mainview/components/app/shared/poster-wall";
import { ListFilterInput } from "@/mainview/components/app/shell/title-search";
import { Button } from "@/mainview/components/ui/button";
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
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@/mainview/components/ui/dropdown-menu";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { TableRow } from "@/mainview/components/ui/table";
import { TableRowsSkeleton } from "@/mainview/components/ui/table-rows-skeleton";
import { ToggleRadio, ToggleRadioItem } from "@/mainview/components/ui/toggle-radio";
import { useAnilistScoreFormat } from "@/mainview/lib/anilist-score-format";
import { animeMatchesListFilter, animeTypeLabel } from "@/mainview/lib/anime-list-filter";
import { useAppTable } from "@/mainview/lib/app-table";
import { formatLocalDate, formatLocalDateTime, formatTimeAgo } from "@/mainview/lib/format-date";
import { useListFilterText } from "@/mainview/lib/list-filter";
import { libraryEpisodeTooltip, listProgressRatio } from "@/mainview/lib/list-progress";
import { requestAnimeDelete, type SelectedAnime, setOrderedAnimeIds, setSelectedAnime, useSelectedAnime } from "@/mainview/lib/selected-anime";
import { matchesShortcut, SHORTCUTS } from "@/mainview/lib/shortcut";
import { usePersistedColumnSizing } from "@/mainview/lib/table-column-sizing";
import { useStoredState } from "@/mainview/lib/use-stored-state";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";
import { ANIME_LIST_SEARCH_TAB, type AnimeListTab, type ListStatus, listStatusSchema } from "@/shared/list";

const tabs = listStatusSchema.options;
const route = getRouteApi("/app/anime-list");

const FACETS = ["all", "airing", "next", "behind"] as const;
type Facet = (typeof FACETS)[number];
type ListGlobalFilter = { text: string; facet: Facet };

const SORT_OPTIONS = [
	{ id: "lastUpdated", desc: true, label: () => t("list.lastUpdated") },
	{ id: "title", desc: false, label: () => t("list.animeTitle") },
	{ id: "progress", desc: true, label: () => t("list.progress") },
	{ id: "score", desc: true, label: () => t("list.score") },
	{ id: "airingDate", desc: false, label: () => t("list.airingDate") },
] as const;
const SORT_KEY = "anime-list-sort";
const DEFAULT_SORT: SortingState = [{ id: "lastUpdated", desc: true }];

// any column header sort, not only the toolbar presets; an empty array is "unsorted" and kept too
const sortSchema = z.array(
	z.object({
		id: z.string().refine((id) => columns.some((column) => (column.id ?? ("accessorKey" in column ? String(column.accessorKey) : "")) === id)),
		desc: z.boolean(),
	}),
);

type AnimeRow = inferRouterOutputs<AppRouter>["anime"]["list"][number];
export type AnimeInfoTab = "main" | "episodes" | "list";
const EMPTY_ROWS: AnimeRow[] = [];

function toSelected(row: AnimeRow, status: ListStatus): SelectedAnime {
	return {
		id: row.id,
		title: row.title,
		folder: row.folder,
		episodes: row.episodes,
		episodesWatched: row.episodesWatched,
		status,
		notes: row.notes ?? "",
		malId: row.malId,
		anilistId: row.anilistId,
	};
}

export function listStatusFallback(tab: AnimeListTab): ListStatus {
	return tab === ANIME_LIST_SEARCH_TAB ? "Currently watching" : tab;
}

function rowListStatus(row: AnimeRow, fallback: ListStatus): ListStatus {
	const parsed = listStatusSchema.safeParse(row.status);
	return parsed.success ? parsed.data : fallback;
}

function hasNextEpisode(row: AnimeRow): boolean {
	return !!row.libraryEpisodes?.includes(row.episodesWatched + 1);
}

function matchesFacet(row: AnimeRow, facet: Facet): boolean {
	switch (facet) {
		case "airing":
			return row.airingStatus === "Currently airing";
		case "next":
			return hasNextEpisode(row);
		case "behind":
			return (row.lastAiredEpisode ?? 0) > row.episodesWatched;
		default:
			return true;
	}
}

function isAiringFinished(status: string | null | undefined): boolean {
	return status === "Finished airing" || status === "Finished" || status === "Cancelled";
}

function ListUserScoreCell({ score }: { score: number | null | undefined }) {
	const format = useAnilistScoreFormat();
	const text = formatScore(score, format);
	return <span className={cn("tabular-nums", score ? undefined : "text-muted-foreground")}>{text}</span>;
}

function PlayingOrAiringCell({ playing, status }: { playing: boolean; status: string | null | undefined }) {
	const { t } = useTranslation();
	if (playing) {
		return (
			<span className='flex justify-center' title={t("list.nowPlaying")}>
				<PlayIcon className='size-3.5 fill-current text-success' aria-label={t("list.nowPlaying")} />
			</span>
		);
	}
	return (
		<span className='flex justify-center'>
			<AiringStatusMark status={status} shape='square' />
		</span>
	);
}

const columns: ColumnDef<AnimeRow>[] = [
	{
		id: "airingStatus",
		accessorKey: "airingStatus",
		header: () => <span className='sr-only'>{t("list.airingStatus")}</span>,
		enableSorting: true,
		enableResizing: false,
		size: 32,
		minSize: 32,
		maxSize: 32,
		meta: { className: "px-2" },
		cell: ({ row, table }) => <PlayingOrAiringCell playing={table.options.meta?.playingId === row.original.id} status={row.original.airingStatus} />,
	},
	{
		accessorKey: "title",
		header: () => t("list.animeTitle"),
		size: 280,
		minSize: 120,
		meta: { className: "min-w-0" },
		cell: ({ row }) => {
			const nextAvailable = hasNextEpisode(row.original);
			return (
				<span
					title={row.original.title}
					className={cn(
						"block min-w-0 truncate font-medium text-sm",
						nextAvailable ? "text-primary" : "text-foreground",
						"[tr[data-playing]_&]:font-semibold [tr[data-playing]_&]:text-inherit",
					)}>
					{row.original.title}
				</span>
			);
		},
	},
	{
		id: "progress",
		accessorFn: (row) => listProgressRatio(row.episodesWatched, row.episodes),
		header: () => (
			<span className='inline-flex items-center gap-1'>
				{t("list.progress")}
				<AnimeListProgressLegend />
			</span>
		),
		// 32 squares (5 px + 1 px gap) and the cell padding never cut off
		size: 220,
		minSize: 208,
		cell: ({ row }) => {
			const finished = isAiringFinished(row.original.airingStatus);
			const nextAiring = row.original.nextAiringAt ? formatLocalDateTime(row.original.nextAiringAt) : undefined;
			return (
				<span
					className='block min-w-0'
					title={libraryEpisodeTooltip({
						watched: row.original.episodesWatched,
						total: row.original.episodes,
						aired: row.original.lastAiredEpisode,
						finished,
						libraryEpisodes: row.original.libraryEpisodes,
						nextAiring: nextAiring && nextAiring !== "-" ? nextAiring : undefined,
					})}>
					<AnimeListProgress
						watched={row.original.episodesWatched}
						total={row.original.episodes}
						available={row.original.availableEpisode}
						aired={row.original.lastAiredEpisode}
						finished={finished}
						status={(row.original.status as ListStatus) ?? "Currently watching"}
						libraryEpisodes={row.original.libraryEpisodes}
					/>
				</span>
			);
		},
	},
	{
		id: "airingDate",
		accessorFn: (row) => row.nextAiringAt ?? (isAiringFinished(row.airingStatus) ? row.endDate : null) ?? undefined,
		sortUndefined: "last",
		header: () => t("list.airingDate"),
		size: 148,
		minSize: 96,
		cell: ({ row }) => {
			const next = row.original.nextAiringAt;
			if (next) {
				const absolute = formatLocalDateTime(next);
				const aired = row.original.lastAiredEpisode ?? 0;
				// the episode number only when the service says how far it aired; "Ep 1" for a 157-episode show is wrong
				const when = formatTimeAgo(next);
				return (
					<span className='tabular-nums text-muted-foreground' title={absolute === "-" ? undefined : absolute}>
						{aired > 0 ? t("list.nextEpisodeIn", { episode: aired + 1, when }) : when}
					</span>
				);
			}
			const last = isAiringFinished(row.original.airingStatus) ? row.original.endDate : null;
			if (last) {
				return <span className='tabular-nums text-muted-foreground'>{formatLocalDate(last)}</span>;
			}
			return <span className='text-muted-foreground'>-</span>;
		},
	},
	{
		accessorKey: "score",
		header: () => t("list.score"),
		size: 76,
		minSize: 56,
		meta: { align: "right" },
		cell: ({ row }) => <ListUserScoreCell score={row.original.score} />,
	},
	{
		accessorKey: "averageScore",
		header: () => t("list.average"),
		size: 92,
		minSize: 64,
		meta: { align: "right" },
		cell: ({ row }) => <span className={cn("tabular-nums", row.original.averageScore ? undefined : "text-muted-foreground")}>{row.original.averageScore}%</span>,
	},
	{
		accessorKey: "type",
		header: () => t("list.type"),
		size: 84,
		cell: ({ row }) => <span className={row.original.type ? undefined : "text-muted-foreground"}>{row.original.type ? animeTypeLabel(row.original.type) : "-"}</span>,
	},
	{
		accessorKey: "season",
		header: () => t("list.season"),
		size: 116,
		cell: ({ row }) => <span className={row.original.season ? undefined : "text-muted-foreground"}>{row.original.season || "-"}</span>,
	},
	{
		accessorKey: "started",
		header: () => t("list.started"),
		size: 112,
		cell: ({ row }) => <span className={cn("tabular-nums", row.original.started ? undefined : "text-muted-foreground")}>{formatLocalDate(row.original.started)}</span>,
	},
	{
		accessorKey: "completed",
		header: () => t("list.completedDate"),
		size: 120,
		cell: ({ row }) => <span className={cn("tabular-nums", row.original.completed ? undefined : "text-muted-foreground")}>{formatLocalDate(row.original.completed)}</span>,
	},
	{
		accessorKey: "lastUpdated",
		header: () => t("list.lastUpdated"),
		size: 128,
		cell: ({ row }) => {
			const absolute = formatLocalDateTime(row.original.lastUpdated);
			return (
				<span className='text-muted-foreground' title={absolute === "-" ? undefined : absolute}>
					{formatTimeAgo(row.original.lastUpdated)}
				</span>
			);
		},
	},
];

const commandParts = {
	Item: ContextMenuItem,
	Sub: ContextMenuSub,
	SubTrigger: ContextMenuSubTrigger,
	SubContent: ContextMenuSubContent,
	Separator: ContextMenuSeparator,
	Shortcut: ContextMenuShortcut,
};

function AnimeListViewToggle({
	value,
	onValueChange,
	posterSize,
	onPosterSizeChange,
}: {
	value: AnimeListViewAs;
	onValueChange: (value: AnimeListViewAs) => void;
	posterSize: PosterTileSize;
	onPosterSizeChange: (value: PosterTileSize) => void;
}) {
	const { t } = useTranslation();
	const [sizeOpen, setSizeOpen] = useState(false);
	return (
		<ToggleRadio
			aria-label={t("list.view")}
			value={value}
			onValueChange={(next) => {
				if (next === "compact" || next === "posters") {
					onValueChange(next);
				}
			}}>
			{/* the grid button opens the size menu only once grid view is active; the first click just switches view */}
			<DropdownMenu open={sizeOpen} onOpenChange={(open) => setSizeOpen(open && value === "posters")}>
				<DropdownMenuTrigger render={<ToggleRadioItem value='posters' aria-label={t("list.posters")} />}>
					<LayoutGridIcon />
					{value === "posters" ? <ChevronDownIcon className='-ml-0.5 size-3' /> : null}
				</DropdownMenuTrigger>
				<DropdownMenuContent align='end'>
					<DropdownMenuRadioGroup
						value={posterSize}
						onValueChange={(next) => {
							if (next === "s" || next === "m" || next === "l" || next === "xl") {
								onPosterSizeChange(next);
							}
						}}>
						<DropdownMenuRadioItem value='s'>{t("list.posterSize.small")}</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value='m'>{t("list.posterSize.medium")}</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value='l'>{t("list.posterSize.large")}</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value='xl'>{t("list.posterSize.extraLarge")}</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
			<ToggleRadioItem value='compact' aria-label={t("list.compact")}>
				<Rows3Icon />
			</ToggleRadioItem>
		</ToggleRadio>
	);
}

export function AnimeListView({
	tab,
	openAnimeId,
	onTabChange,
	onOpenAnime,
}: {
	tab: AnimeListTab;
	openAnimeId: number | undefined;
	onTabChange: (tab: AnimeListTab) => void;
	onOpenAnime: (id: number, infoTab?: AnimeInfoTab) => void;
}) {
	const listFilter = useListFilterText();
	const { t } = useTranslation();
	const facet: Facet = route.useSearch({ select: (search) => search.facet }) ?? "all";
	const navigate = route.useNavigate();
	const clauseProps = useListClauses();
	// must be referentially stable: a new object each render re-runs filtering, whose auto page reset re-renders again (freeze)
	const globalFilter = useMemo<ListGlobalFilter | undefined>(() => (listFilter.trim() || facet !== "all" ? { text: listFilter, facet } : undefined), [listFilter, facet]);
	const searching = listFilter.trim().length > 0;
	const onSearchTab = tab === ANIME_LIST_SEARCH_TAB;
	const groupedSearch = searching && onSearchTab;
	const statusFallback = listStatusFallback(tab);
	const lastListTab = useRef<ListStatus>(statusFallback);
	const wasSearching = useRef(searching);
	if (tab !== ANIME_LIST_SEARCH_TAB) {
		lastListTab.current = tab;
	}
	const listStatus = onSearchTab ? lastListTab.current : statusFallback;
	const utils = trpc.useUtils();
	const listQuery = trpc.anime.list.useQuery(groupedSearch ? {} : { status: listStatus }, {
		placeholderData: (previousData) => {
			if (!previousData) {
				return previousData;
			}
			if (groupedSearch) {
				return previousData;
			}
			return previousData.filter((row) => row.status === listStatus);
		},
	});
	// the "Show adult entries" setting is where each visit starts; the filter checkbox changes it for this visit only
	const adultDefault = trpc.settings.get.useQuery(undefined, { select: (settings) => settings.showAdult }).data ?? false;
	const [adultOverride, setShowAdult] = useState<boolean | null>(null);
	const showAdult = adultOverride ?? adultDefault;
	const rows = useMemo(() => {
		const all = listQuery.data ?? EMPTY_ROWS;
		return showAdult ? all : all.filter((row) => !row.isAdult);
	}, [listQuery.data, showAdult]);
	const settingsQuery = trpc.settings.get.useQuery();
	const playingId =
		trpc.media.nowPlaying.useQuery(undefined, {
			select: (snapshot) => snapshot?.match?.id ?? null,
		}).data ?? null;
	const scan = trpc.library.scan.useMutation();
	const playNext = trpc.library.playNext.useMutation();
	const playRandom = trpc.library.playRandom.useMutation();
	const selected = useSelectedAnime();
	const [sorting, setSorting] = useStoredState(sessionStorage, SORT_KEY, sortSchema, DEFAULT_SORT);
	const [menuRow, setMenuRow] = useState<AnimeRow | null>(null);
	const compactSizing = usePersistedColumnSizing("anime-list");
	const viewAs: AnimeListViewAs = settingsQuery.data?.animeListViewAs ?? "compact";
	const posters = viewAs === "posters";
	const posterSize: PosterTileSize = settingsQuery.data?.animeListPosterSize ?? "m";
	const { columnSizing, onColumnSizingChange } = compactSizing;
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const table = useAppTable({
		data: rows,
		columns,
		...resizableTableOptions,
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getRowId: (row) => String(row.id),
		globalFilterFn: (row, _columnId, filterValue: ListGlobalFilter) => matchesFacet(row.original, filterValue.facet) && animeMatchesListFilter(row.original, filterValue.text),
		onSortingChange: setSorting,
		onColumnSizingChange,
		state: { sorting, globalFilter, columnSizing },
		meta: { playingId },
	});
	const tableRef = useRef(table);
	tableRef.current = table;
	const selectedRef = useRef(selected);
	selectedRef.current = selected;

	const filteredRows = table.getFilteredRowModel().rows;
	const sortedRows = table.getRowModel().rows;
	const posterItems = useMemo(() => sortedRows.map((row) => row.original), [sortedRows]);
	const visualIdsKey = useMemo(() => {
		if (!groupedSearch) {
			return sortedRows.map((row) => row.original.id).join("\0");
		}
		const byStatus = new Map<string, number[]>();
		for (const row of sortedRows) {
			const key = row.original.status ?? "";
			const ids = byStatus.get(key) ?? [];
			ids.push(row.original.id);
			byStatus.set(key, ids);
		}
		return tabs.flatMap((status) => byStatus.get(status) ?? []).join("\0");
	}, [sortedRows, groupedSearch]);

	function selectRow(row: AnimeRow) {
		setSelectedAnime(toSelected(row, rowListStatus(row, statusFallback)));
	}
	// memoized rows keep their first handlers; route them through a ref so they never go stale
	const handlers = {
		selectRow,
		onOpenAnime,
		setMenuRow,
		prefetch: (id: number) => {
			void utils.anime.byId.prefetch({ id }, { staleTime: 30_000 });
		},
		playNext: playNext.mutate,
	};
	const rowHandlers = useRef(handlers);
	rowHandlers.current = handlers;

	const tileHandlers = useMemo(
		() => ({
			open: (row: AnimeRow) => {
				rowHandlers.current.selectRow(row);
				rowHandlers.current.onOpenAnime(row.id, "main");
			},
			menu: (row: AnimeRow) => {
				rowHandlers.current.selectRow(row);
				rowHandlers.current.setMenuRow(row);
			},
			hover: (row: AnimeRow) => {
				rowHandlers.current.prefetch(row.id);
			},
			play: (row: AnimeRow) => {
				rowHandlers.current.playNext({ animeId: row.id });
			},
		}),
		[],
	);

	useEffect(() => {
		const started = searching && !wasSearching.current;
		wasSearching.current = searching;
		if (started) {
			onTabChange(ANIME_LIST_SEARCH_TAB);
			return;
		}
		if (!searching && tab === ANIME_LIST_SEARCH_TAB) {
			onTabChange(lastListTab.current);
		}
	}, [searching, tab, onTabChange]);

	useEffect(() => {
		setOrderedAnimeIds(visualIdsKey === "" ? [] : visualIdsKey.split("\0").map(Number));
	}, [visualIdsKey]);

	useEffect(() => {
		if (!openAnimeId || !listQuery.data) {
			return;
		}
		const openRow = listQuery.data.find((row) => row.id === openAnimeId);
		if (openRow && selected?.id !== openAnimeId) {
			setSelectedAnime(toSelected(openRow, rowListStatus(openRow, statusFallback)));
		}
	}, [openAnimeId, listQuery.data, selected?.id, statusFallback]);

	useEffect(() => {
		return () => {
			setSelectedAnime(null);
			setOrderedAnimeIds([]);
		};
	}, []);

	useEffect(() => {
		function isTypingTarget(target: EventTarget | null): boolean {
			if (!(target instanceof HTMLElement)) {
				return false;
			}
			return Boolean(
				target.closest(
					"input, textarea, select, [contenteditable=true], [data-slot=select-content], [data-slot=dropdown-menu-content], [data-slot=context-menu-content], [data-slot=alert-dialog-content], [data-slot=dialog-content], [data-slot=sheet-content]",
				),
			);
		}

		function onKeyDown(event: KeyboardEvent) {
			if (isTypingTarget(event.target)) {
				return;
			}
			const current = selectedRef.current;
			const row = tableRef.current
				.getRowModel()
				.rows.map((item) => item.original)
				.find((item) => item.id === current?.id);
			if (!row) {
				return;
			}
			if (event.key === "Delete") {
				event.preventDefault();
				requestAnimeDelete(toSelected(row, rowListStatus(row, statusFallback)));
			}
			if (matchesShortcut(event, SHORTCUTS.openFolder)) {
				event.preventDefault();
				void utils.library.episodes.fetch({ animeId: row.id }).then((files) => {
					const folder = shownFolder(row.folder, files);
					if (folder) {
						void desktopRpc.request.openPath({ path: folder });
					}
				});
			}
			if (event.key === "F5") {
				event.preventDefault();
				void scan.mutateAsync();
			}
			if (matchesShortcut(event, SHORTCUTS.playNext)) {
				event.preventDefault();
				void playNext.mutateAsync({ animeId: row.id });
			}
			if (matchesShortcut(event, SHORTCUTS.playRandom)) {
				event.preventDefault();
				void playRandom.mutateAsync({ animeId: row.id });
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [statusFallback, scan, playNext, playRandom, utils]);

	// the row as it is now: a sync can finish while the menu is open
	const menuCurrent = menuRow && (rows.find((row) => row.id === menuRow.id) ?? menuRow);
	const menuAnime = menuCurrent ? toSelected(menuCurrent, rowListStatus(menuCurrent, statusFallback)) : null;
	const skeletonHeaders = table.getFlatHeaders().map((header) => flexRender(header.column.columnDef.header, header.getContext()));

	const statusRows = rows;
	const facetTabs = useMemo(() => FACETS.map((id) => ({ id, label: `${t(`list.facet.${id}`)} ${statusRows.filter((row) => matchesFacet(row, id)).length}` })), [statusRows, t]);
	const sortOption = SORT_OPTIONS.find((option) => option.id === sorting[0]?.id && option.desc === sorting[0]?.desc);

	function setFacet(next: Facet): void {
		void navigate({ search: (prev) => ({ ...prev, facet: next === "all" ? undefined : next }), replace: true });
	}

	function saveListSettings(patch: { animeListViewAs: AnimeListViewAs } | { animeListPosterSize: PosterTileSize }): void {
		startTransition(() => {
			const current = utils.settings.get.getData();
			if (current) {
				utils.settings.get.setData(undefined, { ...current, ...patch });
			}
		});
		void setSettings.mutateAsync(patch);
	}

	return (
		<div className='flex h-full min-h-0 flex-col'>
			<div className='flex shrink-0 items-center gap-2 border-b bg-card px-3 py-1.5'>
				<div className='rounded-lg border border-border/60 p-0.5'>
					<CategoryNav
						items={facetTabs}
						value={facet}
						onValueChange={(id) => setFacet(id as Facet)}
						aria-label={t("list.facet.label")}
						layoutId='anime-list-facets'
						arrows={false}
						compact
					/>
				</div>
				<span className='flex-1' />
				<ListFilterInput placeholder={t("shell.filterThisList")} />
				<ListFilterMenu
					{...clauseProps}
					extra={
						<DropdownMenuCheckboxItem checked={showAdult} onCheckedChange={(checked) => setShowAdult(checked === true)}>
							{t("list.showAdult")}
						</DropdownMenuCheckboxItem>
					}>
					<Button type='button' variant='ghost' aria-label={t("list.filter")}>
						<FilterIcon data-icon='inline-start' />
						<span className='max-lg:hidden'>{t("list.filter")}</span>
						{clauseProps.clauses.length > 0 ? <span className='tabular-nums text-muted-foreground'>{clauseProps.clauses.length}</span> : null}
					</Button>
				</ListFilterMenu>
				<DropdownMenu>
					<DropdownMenuTrigger render={<Button type='button' variant='ghost' aria-label={t("list.sort")} />}>
						<ArrowUpDownIcon data-icon='inline-start' />
						<span className='max-lg:hidden'>{sortOption ? sortOption.label() : t("list.sort")}</span>
					</DropdownMenuTrigger>
					<DropdownMenuContent align='end'>
						<DropdownMenuRadioGroup
							value={sortOption?.id ?? ""}
							onValueChange={(value) => {
								const next = SORT_OPTIONS.find((option) => option.id === value);
								if (next) {
									table.setSorting([{ id: next.id, desc: next.desc }]);
								}
							}}>
							{SORT_OPTIONS.map((option) => (
								<DropdownMenuRadioItem key={option.id} value={option.id}>
									{option.label()}
								</DropdownMenuRadioItem>
							))}
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
				<AnimeListViewToggle
					value={viewAs}
					onValueChange={(next) => saveListSettings({ animeListViewAs: next })}
					posterSize={posterSize}
					onPosterSizeChange={(next) => saveListSettings({ animeListPosterSize: next })}
				/>
			</div>
			<ListClauseChips />
			<div className='min-h-0 flex-1'>
				<ContextMenu>
					<ContextMenuTrigger className='block h-full min-h-0'>
						<ScrollArea gutter={!posters} className='h-full'>
							{listQuery.isPending && !listQuery.data ? <TableRowsSkeleton columnCount={skeletonHeaders.length} headers={skeletonHeaders} /> : null}
							{listQuery.error ? <PlaceholderView icon={CircleAlertIcon} title={t("list.couldNotLoad")} description={listQuery.error.message} /> : null}
							{listQuery.data && listQuery.data.length === 0 ? <PlaceholderView icon={ListIcon} title={t("list.noAnime")} description={t("list.nothingInList")} /> : null}
							{rows.length > 0 && filteredRows.length === 0 ? <PlaceholderView icon={FilterIcon} title={t("list.noMatches")} description={t("list.nothingMatched")} /> : null}
							{filteredRows.length > 0 && posters ? (
								<div className='p-3'>
									<PosterWall
										items={posterItems}
										getKey={(row) => String(row.id)}
										tileWidth={POSTER_TILE_WIDTHS[posterSize]}
										stretch
										rowHeight={posterRowHeight}
										renderTile={(row) => (
											<AnimeListPosterTile
												row={row}
												selected={selected?.id === row.id}
												playing={playingId === row.id}
												onOpen={tileHandlers.open}
												onMenu={tileHandlers.menu}
												onHover={tileHandlers.hover}
												onPlay={tileHandlers.play}
											/>
										)}
									/>
								</div>
							) : null}
							{filteredRows.length > 0 && !posters ? (
								<DataTable
									table={table}
									compact
									rowSize={32}
									fillColumn='title'
									endPad={10}
									rowVersion={(row) => `${row.original.id === selected?.id ? 1 : 0}${row.original.id === playingId ? 1 : 0}`}
									groupBy={groupedSearch ? (row) => rowListStatus(row.original, statusFallback) : undefined}
									groupOrder={tabs}
									groupLabel={(value) => listStatusLabel(String(value))}
									renderRow={(row, cells) => (
										<TableRow
											data-state={selected?.id === row.original.id ? "selected" : undefined}
											data-playing={row.original.id === playingId ? "true" : undefined}
											className={cn(
												"cursor-pointer transition-none",
												row.original.id === playingId
													? "bg-list-playing text-list-playing-foreground data-stripe:bg-list-playing hover:bg-list-playing data-[state=selected]:bg-list-playing"
													: null,
											)}
											onClick={() => {
												rowHandlers.current.selectRow(row.original);
												rowHandlers.current.onOpenAnime(row.original.id, "main");
											}}
											onPointerEnter={() => {
												void utils.anime.byId.prefetch({ id: row.original.id }, { staleTime: 30_000 }).then(() => {
													log.debug("prefetch", row.original.id);
												});
											}}
											onContextMenu={() => {
												rowHandlers.current.selectRow(row.original);
												setMenuRow(row.original);
											}}>
											{cells}
										</TableRow>
									)}
								/>
							) : null}
						</ScrollArea>
					</ContextMenuTrigger>
					<ContextMenuContent className='min-w-56'>
						{menuAnime ? (
							<AnimeItemCommands
								parts={commandParts}
								anime={menuAnime}
								onInformation={() => {
									onOpenAnime(menuAnime.id, "main");
								}}
								onEdit={() => {
									onOpenAnime(menuAnime.id, "list");
								}}
								onDelete={() => {
									requestAnimeDelete(menuAnime);
								}}
							/>
						) : null}
					</ContextMenuContent>
				</ContextMenu>
			</div>
		</div>
	);
}

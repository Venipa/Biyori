import { t, useTranslation } from "@biyori/translations/react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { type ColumnDef, getCoreRowModel, getSortedRowModel, type SortingState } from "@tanstack/react-table";
import type { inferRouterOutputs } from "@trpc/server";
import { CircleAlertIcon, SearchIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AiringStatusMark } from "@/components/app/anime/airing-status";
import { parseAnimeInfoId } from "@/lib/schemas/anime-info-search";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { AnimeItemCommands } from "@/mainview/components/app/anime-info/item-commands";
import { DataTable, resizableTableOptions } from "@/mainview/components/app/shared/data-table";
import { PlaceholderView } from "@/mainview/components/app/shared/placeholder-view";
import { serviceLabel, useActiveService } from "@/mainview/components/app/shell/account-avatar";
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
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { TableRow } from "@/mainview/components/ui/table";
import { TableRowsSkeleton } from "@/mainview/components/ui/table-rows-skeleton";
import { forgetAnilistSearch, rememberAnilistSearch, useAnilistSearches } from "@/mainview/lib/anilist-search-history";
import { useAnimeInfoNav, useAnimeInfoOpen } from "@/mainview/lib/anime-info-nav";
import { animeTypeLabel } from "@/mainview/lib/anime-list-filter";
import { useAppTable } from "@/mainview/lib/app-table";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { useHistoryIds } from "@/mainview/lib/recent-anime";
import { rankWithHistory } from "@/mainview/lib/search-rank";
import { formatSeasonLabel } from "@/mainview/lib/season-view";
import { formatShortcut, SHORTCUTS } from "@/mainview/lib/shortcut";
import { usePersistedColumnSizing } from "@/mainview/lib/table-column-sizing";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";
import { type ListStatus, listStatusSchema } from "@/shared/list";

const route = getRouteApi("/app/search");

type SearchItem = inferRouterOutputs<AppRouter>["anilist"]["search"]["items"][number];
type SearchRow = SearchItem & { listStatus: ListStatus | null };

const columns: ColumnDef<SearchRow>[] = [
	{
		accessorKey: "title",
		header: () => t("search.animeTitle"),
		size: 280,
		minSize: 120,
		cell: ({ row }) => (
			<div className='flex min-w-0 items-center gap-2'>
				<AiringStatusMark status={row.original.status} shape='square' />
				<span className='min-w-0 truncate font-medium text-primary'>{row.original.title}</span>
			</div>
		),
	},
	{
		accessorKey: "format",
		header: () => t("search.type"),
		cell: ({ row }) => (row.original.format ? animeTypeLabel(row.original.format) : "-"),
	},
	{
		accessorKey: "episodes",
		header: () => t("search.episodes"),
		cell: ({ row }) => <span className='tabular-nums'>{row.original.episodes > 0 ? row.original.episodes : "-"}</span>,
	},
	{
		accessorKey: "averageScore",
		header: () => t("search.score"),
		cell: ({ row }) => <span className='tabular-nums'>{row.original.averageScore > 0 ? `${row.original.averageScore}%` : "-"}</span>,
	},
	{
		id: "season",
		accessorFn: (row) => formatSeasonLabel(row.season, row.seasonYear),
		header: () => t("search.season"),
		cell: ({ row }) => formatSeasonLabel(row.original.season, row.original.seasonYear) || "-",
	},
	{
		id: "list",
		accessorFn: (row) => row.listStatus ?? "",
		header: () => t("search.list"),
		size: 130,
		cell: ({ row }) => <ListCell id={row.original.id} status={row.original.listStatus} />,
	},
];

/** List status badge, or a quick add for titles not on the list. */
function ListCell({ id, status }: { id: number; status: ListStatus | null }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const add = trpc.anilist.addFromSearch.useMutation({
		onSuccess: () => {
			void invalidateAnimeQueries(utils, "added", id);
		},
	});
	if (status) {
		return <span className='rounded-full border px-2 py-px text-xs whitespace-nowrap text-muted-foreground'>{listStatusLabel(status)}</span>;
	}
	return (
		<Button
			size='xs'
			variant='secondary'
			disabled={add.isPending}
			onClick={(event) => {
				event.stopPropagation();
				add.mutate({ mediaId: id });
			}}>
			{t("search.add")}
		</Button>
	);
}

const commandParts = {
	Item: ContextMenuItem,
	Sub: ContextMenuSub,
	SubTrigger: ContextMenuSubTrigger,
	SubContent: ContextMenuSubContent,
	Separator: ContextMenuSeparator,
	Shortcut: ContextMenuShortcut,
};

function parseListStatus(value: string | undefined): ListStatus | null {
	if (!value) {
		return null;
	}
	const parsed = listStatusSchema.safeParse(value);
	return parsed.success ? parsed.data : null;
}

export function SearchPage() {
	const { t } = useTranslation();
	const serviceName = serviceLabel(useActiveService());
	const { q, id: openIdRaw } = route.useSearch();
	const openId = useAnimeInfoOpen()?.id ?? parseAnimeInfoId(openIdRaw);
	const animeInfo = useAnimeInfoNav();
	const navigate = route.useNavigate();
	const utils = trpc.useUtils();
	const query = trpc.anilist.search.useQuery({ q, page: 1 }, { enabled: (q ?? "").trim().length > 0 });
	const listedQuery = trpc.anime.listed.useQuery();
	const listed = listedQuery.data;
	const listedById = useMemo(() => new Map((listed ?? []).map((row) => [row.id, row.status])), [listed]);
	const historyIds = useHistoryIds();
	const showAdult = trpc.settings.get.useQuery(undefined, { select: (settings) => settings.showAdult }).data ?? false;
	const items = useMemo(() => {
		const rows = (query.data?.items ?? []).filter((item) => showAdult || !item.isAdult).map((item) => ({ ...item, listStatus: parseListStatus(listedById.get(item.id)) }));
		return rankWithHistory(rows, historyIds);
	}, [listedById, query.data?.items, historyIds, showAdult]);
	const [sorting, setSorting] = useState<SortingState>([]);
	const [menuRow, setMenuRow] = useState<SearchRow | null>(null);
	const { columnSizing, onColumnSizingChange } = usePersistedColumnSizing("search");
	const table = useAppTable({
		data: items,
		columns,
		...resizableTableOptions,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		getRowId: (row) => String(row.id),
		onSortingChange: setSorting,
		onColumnSizingChange,
		state: { sorting, columnSizing },
	});
	const hasQuery = (q ?? "").trim().length > 0;
	const menuStatus = menuRow ? parseListStatus(listedById.get(menuRow.id)) : null;
	const recent = useAnilistSearches();
	const currentQuery = (q ?? "").trim();
	const searchTabs = currentQuery && !recent.some((item) => item.toLowerCase() === currentQuery.toLowerCase()) ? [currentQuery, ...recent] : recent;

	useEffect(() => {
		if (currentQuery) {
			rememberAnilistSearch(currentQuery);
		}
	}, [currentQuery]);

	const closeSearches = async (closed: string[]) => {
		if (closed.some((item) => item.toLowerCase() === currentQuery.toLowerCase())) {
			// leave the search first: while it is open its tab is always shown. Replaced, so Back does not bring it back
			await navigate({ search: { q: searchTabs.find((item) => !closed.includes(item)) }, replace: true });
		}
		closed.forEach(forgetAnilistSearch);
	};

	return (
		<div className='flex h-full min-h-0 flex-col'>
			{searchTabs.length > 0 ? (
				<ScrollArea className='h-auto shrink-0 border-b'>
					<div className='flex w-max min-w-full gap-1 px-2 py-1' role='tablist' aria-label={t("search.recent", { service: serviceName })}>
						{searchTabs.map((query) => {
							const selected = currentQuery.toLowerCase() === query.toLowerCase();
							return (
								<ContextMenu key={query}>
									<ContextMenuTrigger render={<div role='presentation' className='group/search-tab relative flex shrink-0 items-center' />}>
										<Link
											to='/app/search'
											search={{ q: query }}
											role='tab'
											aria-selected={selected}
											className={cn(
												"max-w-45 truncate rounded-md py-1 pr-7 pl-2 text-sm transition-colors",
												selected
													? "bg-accent font-medium text-accent-foreground"
													: "bg-muted/80 text-muted-foreground group-hover/search-tab:bg-foreground/10 group-hover/search-tab:text-foreground dark:bg-muted/40 dark:group-hover/search-tab:bg-muted/75",
											)}>
											{query}
										</Link>
										<Button
											variant='quiet'
											size='icon-xs'
											className={cn(
												"absolute right-1 size-5 hover:bg-foreground/10",
												!selected && "opacity-0 focus-visible:opacity-100 group-focus-within/search-tab:opacity-100 group-hover/search-tab:opacity-100",
											)}
											aria-label={t("search.closeRecent", { query })}
											onClick={() => void closeSearches([query])}>
											<XIcon />
										</Button>
									</ContextMenuTrigger>
									<ContextMenuContent>
										<ContextMenuItem onClick={() => void closeSearches([query])}>{t("common.close")}</ContextMenuItem>
										<ContextMenuItem disabled={searchTabs.length === 1} onClick={() => void closeSearches(searchTabs.filter((item) => item !== query))}>
											{t("search.closeOthers")}
										</ContextMenuItem>
									</ContextMenuContent>
								</ContextMenu>
							);
						})}
					</div>
				</ScrollArea>
			) : null}
			<div className='min-h-0 flex-1'>
				<ContextMenu>
					<ContextMenuTrigger className='block h-full min-h-0'>
						<ScrollArea className='h-full'>
							{query.data?.retriedAs ? (
								<p className='border-b px-3 py-1.5 text-xs text-muted-foreground'>{t("search.retriedAs", { query: q, title: query.data.retriedAs })}</p>
							) : null}
							{!hasQuery ? (
								<PlaceholderView
									icon={SearchIcon}
									title={t("search.searchAnilist", { service: serviceName })}
									description={t("search.searchHint", { keys: formatShortcut(SHORTCUTS.search) })}
								/>
							) : null}
							{hasQuery && query.isPending && items.length === 0 ? (
								<TableRowsSkeleton
									columnCount={columns.length}
									headers={[t("search.animeTitle"), t("search.type"), t("search.episodes"), t("search.score"), t("search.season"), t("search.list")]}
								/>
							) : null}
							{query.error ? <PlaceholderView icon={CircleAlertIcon} title={t("search.failed")} description={query.error.message} /> : null}
							{hasQuery && !query.isPending && !query.error && items.length === 0 ? (
								<PlaceholderView icon={SearchIcon} title={t("search.noResults")} description={t("search.nothingMatched", { query: q })} />
							) : null}
							{items.length > 0 ? (
								<DataTable
									table={table}
									compact
									renderRow={(row, cells) => (
										<TableRow
											data-state={openId === row.original.id ? "selected" : undefined}
											className='cursor-pointer'
											onClick={() => {
												animeInfo.open({
													id: row.original.id,
													infoTab: "main",
												});
											}}
											onPointerEnter={() => {
												void utils.anime.byId.prefetch({ id: row.original.id }, { staleTime: 30_000 });
											}}
											onContextMenu={() => {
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
						{menuRow ? (
							<AnimeItemCommands
								parts={commandParts}
								mode='discover'
								discover={{
									id: menuRow.id,
									title: menuRow.title,
									episodes: menuRow.episodes,
									trailerId: menuRow.trailerId,
									malId: menuRow.malId,
									anilistId: menuRow.anilistId,
									listStatus: menuStatus,
								}}
								onInformation={() => {
									animeInfo.open({ id: menuRow.id, infoTab: "main" });
								}}
							/>
						) : null}
					</ContextMenuContent>
				</ContextMenu>
			</div>
		</div>
	);
}

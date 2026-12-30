import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { type ColumnDef, type ExpandedState, flexRender, getCoreRowModel, getExpandedRowModel, getFilteredRowModel, getGroupedRowModel, type Row } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRightIcon, EllipsisIcon, PlayIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { useAnimeInfoForm } from "@/mainview/components/app/anime-info/info-form";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuGroup, ContextMenuItem, ContextMenuLabel, ContextMenuTrigger } from "@/mainview/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { FilterPillButton } from "@/mainview/components/ui/filter-pill-button";
import { Input } from "@/mainview/components/ui/input";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Spinner } from "@/mainview/components/ui/spinner";
import { airDateLine } from "@/mainview/lib/anime-airing-notice";
import { clearAnimeInfoFromHistory, guardAnimeInfoLeave } from "@/mainview/lib/anime-info-nav";
import { useAppTable } from "@/mainview/lib/app-table";
import {
	currentBlock,
	EPISODE_BLOCK,
	type EpisodeFilter,
	type EpisodeState,
	episodeBlock,
	episodeGrid,
	episodeState,
	matchesEpisodeFilter,
	paneAnchorIndex,
} from "@/mainview/lib/episode-grid";
import { SHOW_IN_FOLDER_KEY } from "@/mainview/lib/platform";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const ROW_HEIGHT = 40;
const BLOCK_HEIGHT = 40;
/** the episode pane shows about ten rows, then scrolls on its own */
const PANE_HEIGHT = 10 * ROW_HEIGHT;
/** blocks only pay off past one block; the overview strip past two */
const STRIP_FROM = 100;
/** one fixed template for every row (each row is its own grid), so columns line up whatever the actions hold */
const ROW_GRID = "grid grid-cols-[2.5rem_minmax(0,1fr)_8rem_4.5rem_6rem_8rem] items-center gap-3 px-3";
const FILTERS: EpisodeFilter[] = ["all", "unwatched", "library", "missing"];
/** the same colours in the overview strip, the block strips and the status column */
const STATE_FILL: Record<EpisodeState, string> = {
	watched: "bg-muted-foreground/45",
	library: "bg-emerald-400/80",
	aired: "bg-amber-400/80",
	upcoming: "bg-muted",
};
const STATE_TEXT: Record<EpisodeState, string> = {
	watched: "text-muted-foreground",
	library: "text-emerald-300",
	aired: "text-amber-300",
	upcoming: "text-muted-foreground",
};

type EpisodeItem = { episode: number };
type BlockCounts = Record<EpisodeState, number>;

export function AnimeEpisodeRows({
	anime,
	readOnly,
}: {
	anime: { id: number; title: string; episodes: number; airingStatus: string | null; lastAiredEpisode: number | null; nextAiringAt?: string | null };
	readOnly: boolean;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const utils = trpc.useUtils();
	const { form } = useAnimeInfoForm();
	const progressValue = useStore(form.store, (state) => state.values.progress);
	const progress = readOnly || typeof progressValue !== "number" ? 0 : progressValue;
	const files = trpc.library.episodeFiles.useQuery({ animeId: anime.id });
	const playEpisode = trpc.library.playEpisode.useMutation();
	const searchTorrents = trpc.torrents.search.useMutation({
		onSuccess: (next) => {
			utils.torrents.list.setData(undefined, next);
		},
	});
	const byEpisode = useMemo(() => {
		const map = new Map<number, NonNullable<typeof files.data>[number]>();
		for (const file of files.data ?? []) {
			if (!map.has(file.episode)) {
				map.set(file.episode, file);
			}
		}
		return map;
	}, [files.data]);
	const local = useMemo(() => new Set(byEpisode.keys()), [byEpisode]);
	const { aired, total } = episodeGrid({ ...anime, progress, localMax: Math.max(0, ...local) });
	const next = progress < total ? progress + 1 : null;
	const stateOf = useCallback((episode: number) => episodeState(episode, progress, local, aired), [progress, local, aired]);
	const grouped = total > EPISODE_BLOCK;
	const lastBlock = episodeBlock(Math.max(total, 1));
	const openEnded = anime.episodes <= 0;
	const current = currentBlock(progress, total);

	const [filter, setFilter] = useState<EpisodeFilter>("all");
	const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>(() => ({ [`block:${current}`]: true }));
	// the block with the next episode opens as progress moves (the stepper, a save)
	useEffect(() => {
		setOpenBlocks((open) => (open[`block:${current}`] ? open : { ...open, [`block:${current}`]: true }));
	}, [current]);
	const [jump, setJump] = useState("");
	const [focusEpisode, setFocusEpisode] = useState<number | null>(null);
	const [focusBlock, setFocusBlock] = useState<number | null>(null);
	const listRef = useRef<HTMLDivElement>(null);

	const counts = useMemo(() => {
		const byFilter: Record<EpisodeFilter, number> = { all: total, unwatched: 0, library: local.size, missing: 0 };
		const blocks: BlockCounts[] = Array.from({ length: lastBlock + 1 }, () => ({ watched: 0, library: 0, aired: 0, upcoming: 0 }));
		for (let episode = 1; episode <= total; episode += 1) {
			const state = episodeState(episode, progress, local, aired);
			const block = blocks[episodeBlock(episode)];
			if (block) {
				block[state] += 1;
			}
			if (matchesEpisodeFilter(state, false, "unwatched")) {
				byFilter.unwatched += 1;
			}
			if (state === "aired") {
				byFilter.missing += 1;
			}
		}
		return { byFilter, blocks };
	}, [total, progress, local, aired, lastBlock]);

	const data = useMemo<EpisodeItem[]>(() => Array.from({ length: total }, (_, index) => ({ episode: index + 1 })), [total]);

	const searchTorrentsAsync = searchTorrents.mutateAsync;
	const findTorrent = useCallback(() => {
		void searchTorrentsAsync({ title: anime.title }).then(() => {
			// leaving the page: unsaved edits get the Save / Discard prompt first
			guardAnimeInfoLeave(() => {
				clearAnimeInfoFromHistory();
				void navigate({ to: "/app/torrents" });
			});
		});
	}, [searchTorrentsAsync, anime.title, navigate]);

	// one list for the ⋯ button and the right-click menu
	const episodeMenu = useCallback(
		(episode: number) => {
			const file = byEpisode.get(episode);
			return [
				...(readOnly ? [] : [{ key: "progress", label: t("anime.setProgressTo", { episode }), run: () => form.setFieldValue("progress", episode) }]),
				...(file ? [{ key: "folder", label: t(SHOW_IN_FOLDER_KEY), run: () => void desktopRpc.request.showInFolder({ path: file.path }) }] : []),
				{ key: "torrents", label: t("anime.searchTorrents"), run: findTorrent },
			];
		},
		[byEpisode, readOnly, t, form, findTorrent],
	);

	const columns = useMemo<ColumnDef<EpisodeItem>[]>(
		() => [
			{ id: "block", accessorFn: (item) => episodeBlock(item.episode) },
			{
				id: "episode",
				// the accessor makes the column filterable; the chip filter runs through it
				accessorFn: (item) => item.episode,
				header: "#",
				cell: ({ row }) => <span className='font-semibold tabular-nums'>{row.original.episode}</span>,
			},
			{
				id: "file",
				header: () => t("anime.columnFile"),
				cell: ({ row }) => {
					const file = byEpisode.get(row.original.episode);
					const state = stateOf(row.original.episode);
					return file ? (
						<span className='block truncate font-mono text-xs' title={file.path}>
							{file.name}
						</span>
					) : (
						<span className='block truncate text-muted-foreground italic'>
							{state !== "upcoming"
								? files.isSuccess
									? t("anime.notInLibrary")
									: ""
								: row.original.episode === aired + 1 && anime.nextAiringAt
									? t("anime.airsAt", { when: airDateLine(anime.nextAiringAt) })
									: t("anime.episodeUpcoming")}
						</span>
					);
				},
			},
			{
				id: "group",
				header: () => t("anime.columnGroup"),
				cell: ({ row }) => <span className='block truncate text-xs text-muted-foreground'>{byEpisode.get(row.original.episode)?.group}</span>,
			},
			{
				id: "quality",
				header: () => t("anime.columnQuality"),
				cell: ({ row }) => <span className='block truncate text-xs text-muted-foreground'>{byEpisode.get(row.original.episode)?.resolution}</span>,
			},
			{
				id: "status",
				header: () => t("anime.columnStatus"),
				cell: ({ row }) => {
					const state = stateOf(row.original.episode);
					return <span className={cn("block truncate text-xs", STATE_TEXT[state])}>{t(STATUS_KEY[state])}</span>;
				},
			},
			{
				id: "actions",
				header: () => null,
				cell: ({ row }) => {
					const { episode } = row.original;
					const file = byEpisode.get(episode);
					const isNext = episode === next;
					return (
						<span className='flex items-center justify-end gap-1'>
							{isNext && !file ? <Badge variant='secondary'>{t("anime.next")}</Badge> : null}
							{file ? (
								isNext ? (
									<Button type='button' size='sm' aria-label={t("anime.playEpisodeFile", { episode })} onClick={() => void playEpisode.mutateAsync({ animeId: anime.id, episode })}>
										<PlayIcon className='fill-current' />
										{t("anime.next")}
									</Button>
								) : (
									<Button
										type='button'
										size='icon-sm'
										variant='ghost'
										className='opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100'
										aria-label={t("anime.playEpisodeFile", { episode })}
										onClick={() => void playEpisode.mutateAsync({ animeId: anime.id, episode })}>
										<PlayIcon />
									</Button>
								)
							) : null}
							{/* torrent search lives only in the row menu, so missing rows stay as quiet as the rest */}
							{
								<DropdownMenu>
									<DropdownMenuTrigger
										render={
											<Button
												type='button'
												size='icon-sm'
												variant='ghost'
												className='opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 data-popup-open:opacity-100'
												aria-label={t("anime.episodeActions", { episode })}
											/>
										}>
										<EllipsisIcon />
									</DropdownMenuTrigger>
									<DropdownMenuContent align='end' className='w-auto'>
										<DropdownMenuGroup>
											<DropdownMenuLabel>{t("anime.episodeNumber", { episode })}</DropdownMenuLabel>
											{episodeMenu(episode).map((item) => (
												<DropdownMenuItem key={item.key} onClick={item.run}>
													{item.label}
												</DropdownMenuItem>
											))}
										</DropdownMenuGroup>
									</DropdownMenuContent>
								</DropdownMenu>
							}
						</span>
					);
				},
			},
		],
		[byEpisode, files.isSuccess, next, anime.id, anime.nextAiringAt, aired, t, stateOf, episodeMenu, playEpisode.mutateAsync],
	);

	const expanded: ExpandedState = filter === "all" ? openBlocks : true;
	const table = useAppTable({
		data,
		columns,
		getRowId: (item) => String(item.episode),
		state: {
			grouping: grouped ? ["block"] : [],
			expanded,
			globalFilter: filter,
			columnVisibility: { block: false },
		},
		globalFilterFn: (row, _column, value: EpisodeFilter) => matchesEpisodeFilter(stateOf(row.original.episode), local.has(row.original.episode), value),
		getColumnCanGlobalFilter: (column) => column.id === "episode",
		onExpandedChange: (updater) => {
			if (filter !== "all") {
				return;
			}
			setOpenBlocks((open) => {
				const nextOpen = typeof updater === "function" ? updater(open) : updater;
				return nextOpen === true ? Object.fromEntries(Array.from({ length: lastBlock + 1 }, (_, block) => [`block:${block}`, true])) : nextOpen;
			});
		},
		groupedColumnMode: false,
		getCoreRowModel: getCoreRowModel(),
		getFilteredRowModel: getFilteredRowModel(),
		getGroupedRowModel: getGroupedRowModel(),
		getExpandedRowModel: getExpandedRowModel(),
	});
	const leafRows = table.getRowModel().rows;
	// blocks of the filtered episodes; each open block lists its own episodes in a pane
	const blockRows = grouped ? table.getGroupedRowModel().rows : null;
	const focusRowId = focusEpisode != null ? String(focusEpisode) : null;

	// a jump (Go to #, the strip) brings its block header into view; the block's pane then scrolls to the episode
	useEffect(() => {
		const block = focusBlock ?? (focusEpisode != null && grouped ? episodeBlock(focusEpisode) : null);
		if (block == null) {
			return;
		}
		const frame = requestAnimationFrame(() => {
			const header = listRef.current?.querySelector<HTMLElement>(`[data-row-id="block:${block}"]`);
			header?.scrollIntoView({ block: "start", behavior: "smooth" });
			if (focusBlock != null) {
				header?.focus({ preventScroll: true });
				setFocusBlock(null);
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [focusBlock, focusEpisode, grouped]);

	const renderEpisode = (row: Row<EpisodeItem>, top: number) => {
		const { episode } = row.original;
		const state = stateOf(episode);
		return (
			<ContextMenu key={row.id}>
				<ContextMenuTrigger
					render={
						<div
							role='row'
							tabIndex={-1}
							data-row-id={row.id}
							aria-rowindex={episode}
							style={{ height: ROW_HEIGHT, transform: `translateY(${top}px)` }}
							className={cn(
								"group/row absolute inset-x-0 top-0 rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
								ROW_GRID,
								grouped && "pl-6",
								episode === next ? "bg-muted/70" : "hover:bg-muted/40 data-popup-open:bg-muted/40",
								state === "watched" && "text-muted-foreground",
							)}
						/>
					}>
					{row.getVisibleCells().map((cell) => (
						<span key={cell.id} role='cell' className='min-w-0'>
							{flexRender(cell.column.columnDef.cell, cell.getContext())}
						</span>
					))}
				</ContextMenuTrigger>
				<ContextMenuContent>
					<ContextMenuGroup>
						<ContextMenuLabel>{t("anime.episodeNumber", { episode })}</ContextMenuLabel>
						{episodeMenu(episode).map((item) => (
							<ContextMenuItem key={item.key} onClick={item.run}>
								{item.label}
							</ContextMenuItem>
						))}
					</ContextMenuGroup>
				</ContextMenuContent>
			</ContextMenu>
		);
	};

	const openBlock = (block: number) => {
		setFilter("all");
		setOpenBlocks((open) => ({ ...open, [`block:${block}`]: true }));
	};

	const goTo = () => {
		const episode = Number(jump);
		if (!Number.isInteger(episode) || episode < 1 || episode > total) {
			return;
		}
		openBlock(episodeBlock(episode));
		setFocusEpisode(episode);
		setJump("");
	};

	const blockLabel = (block: number) => {
		const from = block * EPISODE_BLOCK + 1;
		const to = Math.min(total, from + EPISODE_BLOCK - 1);
		return openEnded && block === lastBlock ? t("anime.blockStillAiring", { from }) : t("anime.blockRange", { from, to });
	};

	return (
		<div className='flex flex-col gap-3'>
			<div className='flex flex-wrap items-center gap-2'>
				<div role='group' aria-label={t("anime.episodeFilters")} className='flex flex-wrap items-center gap-1.5'>
					{FILTERS.map((option) => (
						<FilterPillButton
							key={option}
							size='sm'
							aria-pressed={filter === option}
							className={cn(filter === option && "border-transparent bg-foreground text-background hover:bg-foreground/90")}
							onClick={() => setFilter(option)}>
							{t(FILTER_KEY[option])}
							<span className='tabular-nums opacity-60'>{counts.byFilter[option]}</span>
						</FilterPillButton>
					))}
				</div>
				{files.isPending ? <Spinner size='sm' /> : null}
				{files.isError ? (
					<p role='alert' className='flex items-center gap-2 text-sm text-destructive'>
						{t("errorBoundary.message")}
						<Button type='button' size='sm' variant='outline' onClick={() => void files.refetch()}>
							{t("errorBoundary.retry")}
						</Button>
					</p>
				) : null}
				<label className='ml-auto flex items-center gap-1.5 text-xs text-muted-foreground'>
					{t("anime.goToEpisode")}
					<Input
						className='h-7 w-20 tabular-nums'
						inputMode='numeric'
						value={jump}
						onChange={(event) => setJump(event.target.value.replace(/\D/g, ""))}
						onKeyDown={(event) => {
							if (event.key === "Enter") {
								event.preventDefault();
								goTo();
							}
						}}
					/>
				</label>
			</div>
			{total >= STRIP_FROM ? (
				<div className='flex flex-col gap-1'>
					<div role='group' aria-label={t("anime.episodeOverview")} className='flex h-3.5 gap-0.5'>
						{counts.blocks.map((block, index) => {
							const size = block.watched + block.library + block.aired + block.upcoming;
							const label = blockLabel(index);
							return (
								<button
									// biome-ignore lint/suspicious/noArrayIndexKey: blocks are positional and never reorder
									key={index}
									type='button'
									title={`${label}: ${blockSummary(block, t)}`}
									aria-label={`${label}: ${blockSummary(block, t)}`}
									onClick={() => {
										openBlock(index);
										setFocusBlock(index);
									}}
									className='flex min-w-0 flex-1 overflow-hidden rounded-xs outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring'>
									{(["watched", "library", "aired", "upcoming"] as const).map((state) =>
										block[state] > 0 ? <span key={state} className={STATE_FILL[state]} style={{ width: `${(block[state] / size) * 100}%` }} /> : null,
									)}
								</button>
							);
						})}
					</div>
					<div className='flex justify-between text-[0.625rem] text-muted-foreground tabular-nums'>
						<span>1</span>
						<span>{openEnded ? t("anime.blockStillAiring", { from: total }) : total}</span>
					</div>
				</div>
			) : null}
			<div role='table' aria-label={t("anime.episodes")} aria-rowcount={total} className='flex flex-col'>
				{table.getHeaderGroups().map((headerGroup) => (
					<div
						key={headerGroup.id}
						role='row'
						className={cn(ROW_GRID, "pr-5.5", grouped && "pl-6", "h-8 border-b border-border/60 text-[0.6875rem] font-medium tracking-wide text-muted-foreground uppercase")}>
						{headerGroup.headers.map((header) => (
							<span key={header.id} role='columnheader' className='truncate'>
								{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
							</span>
						))}
					</div>
				))}
				{leafRows.length === 0 ? <p className='px-3 py-6 text-sm text-muted-foreground'>{t("anime.noEpisodeMatches")}</p> : null}
				<div ref={listRef} className='flex flex-col'>
					{blockRows ? (
						blockRows.map((blockRow) => {
							const block = Number(blockRow.groupingValue);
							return (
								<div key={blockRow.id} role='rowgroup' className='flex flex-col'>
									<BlockRow
										row={blockRow}
										label={blockLabel(block)}
										summary={blockSummary(counts.blocks[block] ?? { watched: 0, library: 0, aired: 0, upcoming: 0 }, t)}
										states={Array.from({ length: Math.min(EPISODE_BLOCK, total - block * EPISODE_BLOCK) }, (_, offset) => stateOf(block * EPISODE_BLOCK + offset + 1))}
										canToggle={filter === "all"}
									/>
									{blockRow.getIsExpanded() ? (
										<EpisodePane
											rows={blockRow.subRows}
											renderRow={renderEpisode}
											focusRowId={focusRowId}
											onFocused={() => setFocusEpisode(null)}
											nextEpisode={next ?? total + 1}
										/>
									) : null}
								</div>
							);
						})
					) : (
						<EpisodePane rows={leafRows} renderRow={renderEpisode} focusRowId={focusRowId} onFocused={() => setFocusEpisode(null)} nextEpisode={next ?? total + 1} />
					)}
				</div>
			</div>
		</div>
	);
}

/** Episodes in their own scroll pane about ten rows tall, virtualized, so a long block never pushes the rest of the page away. */
function EpisodePane({
	rows,
	renderRow,
	focusRowId,
	onFocused,
	nextEpisode,
}: {
	rows: Row<EpisodeItem>[];
	renderRow: (row: Row<EpisodeItem>, top: number) => React.ReactNode;
	focusRowId: string | null;
	onFocused: () => void;
	nextEpisode: number | null;
}) {
	const scrollRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		count: rows.length,
		getScrollElement: () => scrollRef.current,
		// fixed row height: positions are exact, nothing is measured
		estimateSize: () => ROW_HEIGHT,
		getItemKey: (index) => rows[index]?.id ?? index,
		overscan: 8,
	});
	// on open: the next episode in the middle (the virtualizer clamps near the end); a block that is all behind it shows its end
	const openedRef = useRef(false);
	useEffect(() => {
		if (openedRef.current || rows.length === 0 || focusRowId != null || nextEpisode == null) {
			return;
		}
		const anchor = paneAnchorIndex(
			rows.map((row) => row.original.episode),
			nextEpisode,
		);
		// marked done inside the frame: a dev double-run cancels the first frame and must still scroll
		const frame = requestAnimationFrame(() => {
			openedRef.current = true;
			if (anchor) {
				virtualizer.scrollToIndex(anchor.index, { align: anchor.align });
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [rows, focusRowId, nextEpisode, virtualizer]);
	useEffect(() => {
		const index = focusRowId == null ? -1 : rows.findIndex((row) => row.id === focusRowId);
		if (index < 0) {
			return;
		}
		virtualizer.scrollToIndex(index, { align: "center" });
		const frame = requestAnimationFrame(() => {
			scrollRef.current?.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(focusRowId ?? "")}"]`)?.focus({ preventScroll: true });
			onFocused();
		});
		return () => cancelAnimationFrame(frame);
	}, [focusRowId, rows, virtualizer, onFocused]);
	return (
		// the scrollbar's room is kept even when nothing scrolls: the header's pr-5.5 (px-3 plus these 10 px) counts on it
		<ScrollArea className='h-auto' viewportClassName='border-r-10' viewportRef={scrollRef} viewportStyle={{ maxHeight: PANE_HEIGHT }}>
			<div className='relative' style={{ height: virtualizer.getTotalSize() }}>
				{virtualizer.getVirtualItems().map((item) => {
					const row = rows[item.index];
					return row ? renderRow(row, item.start) : null;
				})}
			</div>
		</ScrollArea>
	);
}

const FILTER_KEY = {
	all: "anime.episodeFilterAll",
	unwatched: "anime.episodeFilterUnwatched",
	library: "anime.episodeFilterLibrary",
	missing: "anime.episodeFilterMissing",
} as const satisfies Record<EpisodeFilter, string>;

const STATUS_KEY = {
	watched: "anime.episodeStatusWatched",
	library: "anime.episodeStatusLibrary",
	aired: "anime.episodeStatusMissing",
	upcoming: "anime.episodeStatusUpcoming",
} as const satisfies Record<EpisodeState, string>;

function blockSummary(
	block: BlockCounts,
	t: (key: "anime.blockWatched" | "anime.blockHere" | "anime.blockMissing" | "anime.blockUpcoming", options: { count: number }) => string,
): string {
	return [
		block.watched > 0 ? t("anime.blockWatched", { count: block.watched }) : null,
		block.library > 0 ? t("anime.blockHere", { count: block.library }) : null,
		block.aired > 0 ? t("anime.blockMissing", { count: block.aired }) : null,
		block.upcoming > 0 ? t("anime.blockUpcoming", { count: block.upcoming }) : null,
	]
		.filter(Boolean)
		.join(" · ");
}

/** A block of 50 episodes: range, counts and one mark per episode; toggles open unless a filter holds every block open. */
function BlockRow({ row, label, summary, states, canToggle }: { row: Row<EpisodeItem>; label: string; summary: string; states: EpisodeState[]; canToggle: boolean }) {
	const open = row.getIsExpanded();
	return (
		<div role='row' style={{ height: BLOCK_HEIGHT }}>
			<button
				type='button'
				role='cell'
				data-row-id={row.id}
				aria-expanded={open}
				disabled={!canToggle}
				onClick={() => row.toggleExpanded()}
				className='flex h-[calc(100%-4px)] w-full scroll-mt-14 items-center gap-3 rounded-md bg-muted/40 px-3 text-left text-sm transition-colors outline-none hover:bg-muted/70 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-muted/40'>
				<ChevronRightIcon
					aria-hidden
					className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-90")}
				/>
				<span className='shrink-0 font-semibold tabular-nums'>{label}</span>
				<span className='min-w-0 truncate text-xs text-muted-foreground'>{summary}</span>
				<span aria-hidden className='ml-auto flex h-2.5 shrink-0 gap-px'>
					{states.map((state, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: one mark per episode slot
						<span key={index} className={cn("w-[3px] rounded-[1px]", STATE_FILL[state])} />
					))}
				</span>
			</button>
		</div>
	);
}

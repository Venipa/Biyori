import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { HistoryIcon, SearchIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { serviceLabel, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/mainview/components/ui/dialog";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Spinner } from "@/mainview/components/ui/spinner";
import { forgetAnilistSearch, rememberAnilistSearch, useAnilistSearches } from "@/mainview/lib/anilist-search-history";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { animeTypeLabel } from "@/mainview/lib/anime-list-filter";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { listProgressLabel } from "@/mainview/lib/list-progress";
import { useHistoryIds, useRecentAnimeIds } from "@/mainview/lib/recent-anime";
import { setSearchPaletteOpen, useSearchPaletteOpen } from "@/mainview/lib/search-palette";
import { rankWithHistory } from "@/mainview/lib/search-rank";
import { formatSeasonLabel } from "@/mainview/lib/season-view";
import { formatShortcut, matchesShortcut, SHORTCUTS } from "@/mainview/lib/shortcut";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const DEBOUNCE_MS = 250;
const SECTION_LIMIT = 5;

type Option = { kind: "search"; q: string } | { kind: "anime"; id: number } | { kind: "all" };

function isEditable(target: EventTarget | null): boolean {
	return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** Ctrl+F (⌘F on macOS) anywhere, or / outside text fields, opens search. */
function useSearchShortcut(): void {
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent): void {
			const ctrlF = matchesShortcut(event, SHORTCUTS.search);
			const slash = event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditable(event.target);
			if (ctrlF || slash) {
				event.preventDefault();
				setSearchPaletteOpen(true);
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);
}

/** Title-bar button and the search window it opens. */
export function SearchPalette() {
	const { t } = useTranslation();
	const open = useSearchPaletteOpen();
	useSearchShortcut();
	return (
		<>
			<button
				type='button'
				onClick={() => setSearchPaletteOpen(true)}
				aria-label={t("common.search")}
				className='flex h-6 w-full items-center gap-2 max-[900px]:justify-center max-[900px]:px-0 rounded-md border border-input bg-background/60 px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground dark:bg-input/30 dark:hover:bg-input/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'>
				<SearchIcon aria-hidden className='size-3.5 shrink-0' />
				<span className='flex-1 text-left max-[900px]:hidden'>{t("common.search")}</span>
				<span className='max-[900px]:hidden'>
					<Kbd>{formatShortcut(SHORTCUTS.search)}</Kbd>
				</span>
			</button>
			<Dialog open={open} onOpenChange={setSearchPaletteOpen}>
				<DialogContent showCloseButton={false} className='top-[12vh] translate-y-0 grid-cols-[minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-xl'>
					<DialogTitle className='sr-only'>{t("common.search")}</DialogTitle>
					{open ? <PaletteBody /> : null}
				</DialogContent>
			</Dialog>
		</>
	);
}

function Kbd({ children }: { children: ReactNode }) {
	return <kbd className='shrink-0 rounded border px-1 font-sans text-[0.625rem] text-muted-foreground'>{children}</kbd>;
}

function PaletteBody() {
	const { t } = useTranslation();
	const serviceName = serviceLabel(useActiveService());
	const navigate = useNavigate();
	const animeInfo = useAnimeInfoNav();
	const utils = trpc.useUtils();
	const [q, setQ] = useState("");
	const [debouncedQ, setDebouncedQ] = useState("");
	const [active, setActive] = useState(0);
	const trimmed = q.trim();
	useEffect(() => {
		const timer = setTimeout(() => {
			setDebouncedQ(trimmed);
			setActive(0);
		}, DEBOUNCE_MS);
		return () => clearTimeout(timer);
	}, [trimmed]);
	const searching = debouncedQ.length >= 2;
	const historyIds = useHistoryIds();
	const recentSearches = useAnilistSearches().slice(0, 3);
	const recentIds = useRecentAnimeIds().slice(0, 3);
	const listed = trpc.anime.listed.useQuery().data;
	const local = trpc.anime.suggest.useQuery({ q: debouncedQ }, { enabled: searching });
	const remote = trpc.anilist.search.useQuery({ q: debouncedQ, page: 1 }, { enabled: searching, staleTime: 5 * 60_000 });
	const addFromSearch = trpc.anilist.addFromSearch.useMutation({
		onSuccess: (_data, variables) => {
			void invalidateAnimeQueries(utils, "added", variables.mediaId);
		},
	});
	const showAdult = trpc.settings.get.useQuery(undefined, { select: (settings) => settings.showAdult }).data ?? false;
	const listedIds = new Set((listed ?? []).map((row) => row.id));
	const localHits = searching ? rankWithHistory(local.data ?? [], historyIds).slice(0, SECTION_LIMIT) : [];
	const remoteHits = searching
		? rankWithHistory(
				(remote.data?.items ?? []).filter((item) => !listedIds.has(item.id) && (showAdult || !item.isAdult)),
				historyIds,
			).slice(0, SECTION_LIMIT)
		: [];

	const options: Option[] = searching
		? [...localHits.map((item) => ({ kind: "anime" as const, id: item.id })), ...remoteHits.map((item) => ({ kind: "anime" as const, id: item.id })), { kind: "all" as const }]
		: [...recentSearches.map((item) => ({ kind: "search" as const, q: item })), ...recentIds.map((id) => ({ kind: "anime" as const, id }))];
	const activeIndex = Math.min(active, Math.max(options.length - 1, 0));
	useLayoutEffect(() => {
		document.getElementById(`search-option-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
	}, [activeIndex]);

	function close(): void {
		setSearchPaletteOpen(false);
	}
	function showAll(): void {
		if (!trimmed) {
			return;
		}
		rememberAnilistSearch(trimmed);
		close();
		void navigate({ to: "/app/search", search: { q: trimmed } });
	}
	function choose(option: Option | undefined): void {
		if (!option) {
			return;
		}
		if (option.kind === "search") {
			setQ(option.q);
			return;
		}
		if (option.kind === "all") {
			showAll();
			return;
		}
		if (trimmed) {
			rememberAnilistSearch(trimmed);
		}
		close();
		animeInfo.open({ id: option.id, infoTab: "main" });
	}

	let index = -1;
	function row(key: string, option: Option, content: ReactNode, trailing?: ReactNode) {
		index += 1;
		const own = index;
		return (
			<div
				key={key}
				id={`search-option-${own}`}
				role='option'
				aria-selected={own === activeIndex}
				tabIndex={-1}
				className={cn("group/option flex min-w-0 items-center gap-2.5 rounded-md px-2 py-1.5 text-sm", own === activeIndex ? "bg-muted" : "hover:bg-muted/60")}
				onMouseMove={() => setActive(own)}
				onMouseDown={(event) => event.preventDefault()}
				onClick={() => choose(option)}>
				{content}
				{trailing}
			</div>
		);
	}

	return (
		<div className='flex flex-col'>
			<div className='flex items-center gap-2.5 border-b px-3'>
				<SearchIcon aria-hidden className='size-4 shrink-0 text-muted-foreground' />
				<input
					autoFocus
					value={q}
					onChange={(event) => setQ(event.target.value)}
					placeholder={t("search.placeholder", { service: serviceName })}
					aria-label={t("common.search")}
					role='combobox'
					aria-expanded
					aria-controls='search-options'
					aria-activedescendant={options.length > 0 ? `search-option-${activeIndex}` : undefined}
					className='h-11 min-w-0 flex-1 bg-transparent text-[0.9375rem] outline-none placeholder:text-muted-foreground'
					onKeyDown={(event) => {
						if (event.key === "ArrowDown" || event.key === "ArrowUp") {
							event.preventDefault();
							const step = event.key === "ArrowDown" ? 1 : -1;
							setActive((activeIndex + step + options.length) % Math.max(options.length, 1));
						} else if (event.key === "Enter") {
							event.preventDefault();
							if (matchesShortcut(event, SHORTCUTS.searchAll)) {
								showAll();
							} else {
								choose(options[activeIndex]);
							}
						}
					}}
				/>
				{searching && (local.isFetching || remote.isFetching) ? <Spinner size='sm' /> : null}
				<Kbd>Esc</Kbd>
			</div>
			<ScrollArea className='h-auto max-h-[60vh]' viewportClassName='h-auto max-h-[60vh]'>
				<div id='search-options' role='listbox' aria-label={t("search.suggestions")} className='flex flex-col p-1.5'>
					{searching ? (
						<>
							{localHits.length > 0 ? <Section title={t("search.onYourList")} /> : null}
							{localHits.map((item) => {
								const progress = listProgressLabel(item.episodesWatched, item.episodes);
								return row(
									`l${item.id}`,
									{ kind: "anime", id: item.id },
									<Hit id={item.id} coverUrl={item.coverUrl} title={item.title} meta={[item.type ? animeTypeLabel(item.type) : null, `${progress.watched}/${progress.total}`]} />,
									<Badge>{listStatusLabel(item.status)}</Badge>,
								);
							})}
							{remoteHits.length > 0 ? <Section title={t("search.anilist", { service: serviceName })} /> : null}
							{remoteHits.map((item) =>
								row(
									`r${item.id}`,
									{ kind: "anime", id: item.id },
									<Hit
										id={item.id}
										coverUrl={item.coverUrl}
										title={item.title}
										meta={[
											item.format ? animeTypeLabel(item.format) : null,
											formatSeasonLabel(item.season, item.seasonYear),
											item.averageScore > 0 ? `${item.averageScore}%` : null,
										]}
									/>,
									<Button
										size='xs'
										variant='secondary'
										disabled={addFromSearch.isPending}
										onMouseDown={(event) => event.stopPropagation()}
										onClick={(event) => {
											event.stopPropagation();
											addFromSearch.mutate({ mediaId: item.id });
										}}>
										{t("search.add")}
									</Button>,
								),
							)}
							{!local.isFetching && !remote.isFetching && localHits.length === 0 && remoteHits.length === 0 ? (
								<p className='px-2 py-3 text-sm text-muted-foreground'>{t("search.nothingMatched", { query: debouncedQ })}</p>
							) : null}
							<div aria-hidden className='-mx-1.5 my-1 h-px bg-border' />
							{row(
								"all",
								{ kind: "all" },
								<>
									<SearchIcon aria-hidden className='size-3.5 shrink-0 text-muted-foreground' />
									<span className='min-w-0 flex-1 truncate text-muted-foreground'>{t("search.showAll", { query: trimmed, service: serviceName })}</span>
								</>,
								<Kbd>{formatShortcut(SHORTCUTS.searchAll)}</Kbd>,
							)}
						</>
					) : (
						<>
							{recentSearches.length > 0 ? <Section title={t("search.recentSearches")} /> : null}
							{recentSearches.map((item) =>
								row(
									`s${item}`,
									{ kind: "search", q: item },
									<>
										<HistoryIcon aria-hidden className='mx-1.5 size-4 shrink-0 text-muted-foreground' />
										<span className='min-w-0 flex-1 truncate'>{item}</span>
									</>,
									<Button
										variant='quiet'
										size='icon-xs'
										className='size-5 opacity-0 transition-none group-aria-selected/option:opacity-100 hover:bg-foreground/10 focus-visible:opacity-100'
										aria-label={t("search.closeRecent", { query: item })}
										onClick={(event) => {
											event.stopPropagation();
											forgetAnilistSearch(item);
										}}>
										<XIcon />
									</Button>,
								),
							)}
							{recentIds.length > 0 ? <Section title={t("search.recentlyOpened")} /> : null}
							{recentIds.map((id) => row(`o${id}`, { kind: "anime", id }, <RecentHit id={id} />))}
							{recentSearches.length === 0 && recentIds.length === 0 ? (
								<p className='px-2 py-3 text-sm text-muted-foreground'>{t("search.paletteHint", { service: serviceName })}</p>
							) : null}
						</>
					)}
				</div>
			</ScrollArea>
			<div className='flex items-center gap-1.5 border-t bg-muted/30 px-3 py-2 text-[0.6875rem] text-muted-foreground'>
				<Kbd>↑</Kbd>
				<Kbd>↓</Kbd> {t("search.hintMove")} · <Kbd>↵</Kbd> {t("search.hintOpen")} · <Kbd>{formatShortcut(SHORTCUTS.searchAll)}</Kbd> {t("search.hintAll", { service: serviceName })}
			</div>
		</div>
	);
}

function Section({ title }: { title: string }) {
	return <p className='px-2 pt-2 pb-1 text-[0.6875rem] text-muted-foreground'>{title}</p>;
}

function Badge({ children }: { children: ReactNode }) {
	return <span className='shrink-0 rounded-full border px-2 py-px text-[0.6875rem] whitespace-nowrap text-muted-foreground'>{children}</span>;
}

function Hit({ id, coverUrl, title, meta }: { id: number; coverUrl?: string | null; title: string; meta: Array<string | null | undefined> }) {
	return (
		<>
			<AnimeCover id={id} coverUrl={coverUrl || undefined} alt='' lazy className='aspect-2/3 w-6 shrink-0 overflow-hidden rounded-sm bg-muted' />
			<span className='flex min-w-0 flex-1 flex-col'>
				<span className='truncate'>{title}</span>
				<span className='truncate text-xs text-muted-foreground tabular-nums'>{meta.filter(Boolean).join(" · ")}</span>
			</span>
		</>
	);
}

function RecentHit({ id }: { id: number }) {
	const detail = trpc.anime.byId.useQuery({ id }, { staleTime: 60_000 }).data;
	return (
		<Hit
			id={id}
			coverUrl={detail?.coverUrl}
			title={detail?.title ?? "…"}
			meta={[detail?.type ? animeTypeLabel(detail.type) : null, detail?.status ? listStatusLabel(detail.status) : null]}
		/>
	);
}

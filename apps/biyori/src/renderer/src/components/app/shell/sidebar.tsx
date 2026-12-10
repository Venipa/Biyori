import { useTranslation } from "@biyori/translations/react";
import { Link, useRouterState } from "@tanstack/react-router";
import { BarChart3Icon, CalendarDaysIcon, DownloadIcon, FolderIcon, HistoryIcon, HomeIcon, PlayIcon, RssIcon } from "lucide-react";
import type { ReactNode } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { clearListFilterText, useListFilterText } from "@/mainview/lib/list-filter";
import { useUpdateStatus } from "@/mainview/lib/update-status";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import { ANIME_LIST_SEARCH_TAB, animeListTabSchema, listStatusSchema } from "@/shared/list";

const listItems = [
	{ to: "/app/library", labelKey: "nav.library", icon: FolderIcon },
	{ to: "/app/history", labelKey: "nav.history", icon: HistoryIcon },
	{ to: "/app/statistics", labelKey: "nav.statistics", icon: BarChart3Icon },
] as const;

const toolItems = [
	{ to: "/app/seasons", labelKey: "nav.seasons", icon: CalendarDaysIcon },
	{ to: "/app/torrents", labelKey: "nav.torrents", icon: RssIcon },
] as const;

const otherListStatuses = listStatusSchema.options.filter((status) => status !== "Currently watching");

const otherStatusNav = {
	Completed: { labelKey: "nav.completed", dot: "bg-list-completed-foreground" },
	"On hold": { labelKey: "nav.onHold", dot: "bg-list-hold-foreground" },
	Dropped: { labelKey: "nav.dropped", dot: "bg-list-dropped-foreground" },
	"Plan to watch": { labelKey: "nav.planToWatch", dot: "bg-list-planned-foreground" },
} as const satisfies Record<(typeof otherListStatuses)[number], { labelKey: string; dot: string }>;

// midarr's sidebar row states 1:1 (muted text at rest is biyori's); the active row also needs data-active for the pill
const navItemClass =
	"nav-pill flex h-8 w-full items-center gap-2 rounded-md p-2 text-left text-sm text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:bg-foreground/20 active:bg-sidebar-accent active:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0";

function navItemProps(active: boolean) {
	return { "aria-current": active ? ("page" as const) : undefined, "data-active": active ? "" : undefined, className: navItemClass };
}

function NavGroup({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className='flex flex-col gap-px'>
			<p className='px-2.5 pt-3 pb-1 text-[11px] text-muted-foreground/80'>{label}</p>
			{children}
		</div>
	);
}

function NavCount({ value }: { value: number | undefined }) {
	return value ? <span className='text-xs text-muted-foreground tabular-nums in-data-active:text-sidebar-accent-foreground'>{value}</span> : null;
}

export function AppSidebar() {
	const { t } = useTranslation();
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const historyQuery = trpc.history.queuedCount.useQuery(undefined, {
		refetchInterval: (query) => ((query.state.data ?? 0) > 0 ? 3_000 : false),
	});
	const queuedCount = historyQuery.data ?? 0;
	const update = useUpdateStatus();

	return (
		<nav aria-label={t("nav.main")} className='relative z-30 flex h-full min-h-0 w-56 shrink-0 flex-col gap-2 border-r bg-sidebar p-2'>
			<div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
				<NowPlayingNavLink active={pathname === "/app/now-playing"} />
				<NavGroup label={t("nav.library")}>
					<AnimeListNavSection pathname={pathname} />
					{listItems.map((item) => (
						<NavLink key={item.to} {...item} active={pathname === item.to} badge={item.to === "/app/history" ? queuedCount : undefined} />
					))}
				</NavGroup>
				<NavGroup label={t("nav.discover")}>
					{toolItems.map((item) => (
						<NavLink key={item.to} {...item} active={pathname === item.to} />
					))}
				</NavGroup>
				{update.updateAvailable ? (
					<button
						type='button'
						className={cn(navItemClass, "mt-auto")}
						title={update.updateReady ? t("nav.downloaded") : undefined}
						onClick={() => {
							void desktopRpc.request.openUpdate({});
						}}>
						<DownloadIcon className='size-4 shrink-0' />
						<span className='flex-1 truncate'>{update.remoteVersion ? t("nav.version", { version: update.remoteVersion }) : t("nav.updateAvailable")}</span>
						<span aria-hidden className='size-1.5 rounded-full bg-primary' />
					</button>
				) : null}
			</div>
		</nav>
	);
}

function nowPlayingSubLines(
	snapshot: {
		media: { player: string } | null;
		parsed: {
			title: string;
			season: number | null;
			episode: number | null;
			group: string | null;
		} | null;
		match: { title: string; type: string | null } | null;
	},
	labels: { movie: string; episode: (episode: number) => string },
): string[] {
	const title = snapshot.match?.title ?? snapshot.parsed?.title;
	if (!snapshot.media || !title) {
		return [];
	}
	const lines = [title];
	if (snapshot.match?.type === "Movie") {
		lines.push(labels.movie);
	} else if (snapshot.parsed?.episode != null) {
		lines.push(labels.episode(snapshot.parsed.episode));
	}
	return lines;
}

function NowPlayingNavLink({ active }: { active: boolean }) {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	const snapshot = trpc.media.nowPlaying.useQuery().data;
	const playing = Boolean(snapshot?.media);
	const latest = trpc.history.latest.useQuery(undefined, { enabled: !playing });
	const [title, episodeLabel] =
		playing && snapshot
			? nowPlayingSubLines(snapshot, {
					movie: t("nowPlaying.movie"),
					episode: (episode) => t("nowPlaying.episodeNumber", { episode }),
				})
			: [latest.data?.title];
	const coverId = playing ? snapshot?.match?.id : latest.data?.animeId;
	const coverUrl = playing ? snapshot?.match?.coverUrl : latest.data?.coverUrl;
	const rowClass = "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-sidebar-accent/60 focus-visible:bg-foreground/20 active:bg-sidebar-accent";
	const media = title ? (
		<>
			<AnimeCover id={coverId ?? null} coverUrl={coverUrl || undefined} alt='' className='aspect-2/3 w-10 shrink-0 overflow-hidden rounded-sm bg-muted' />
			<span className='flex min-w-0 flex-1 flex-col gap-0.5'>
				<span className='line-clamp-2 text-xs text-foreground/90'>{title}</span>
				<span className='flex items-center gap-1 text-xs text-muted-foreground'>
					{playing ? <PlayIcon aria-hidden className='size-3 shrink-0 fill-list-playing-foreground text-list-playing-foreground' /> : null}
					<span className='truncate'>{playing ? [t("nowPlaying.kicker"), episodeLabel].filter(Boolean).join(" · ") : t("nav.lastPlayed")}</span>
				</span>
			</span>
		</>
	) : null;

	return (
		<div className='flex flex-col gap-0.5'>
			<Link to='/app/now-playing' {...navItemProps(active)}>
				<HomeIcon />
				<span className='flex-1 truncate'>{t("nav.home")}</span>
			</Link>
			{media && playing ? (
				<Link to='/app/now-playing' className={rowClass}>
					{media}
				</Link>
			) : media && coverId != null ? (
				<button
					type='button'
					className={rowClass}
					onClick={() => {
						animeInfo.open({ id: coverId, infoTab: "main", title, coverUrl: coverUrl || undefined });
					}}>
					{media}
				</button>
			) : null}
		</div>
	);
}

function listTabFromSearch(search: unknown): unknown {
	if (search == null) {
		return undefined;
	}
	if (typeof search === "string") {
		return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search).get("tab") ?? undefined;
	}
	if (typeof search === "object" && "tab" in search) {
		return search.tab;
	}
	return undefined;
}

function AnimeListNavSection({ pathname }: { pathname: string }) {
	const { t } = useTranslation();
	const listFilter = useListFilterText();
	const searching = listFilter.trim().length > 0;
	const countsQuery = trpc.anime.counts.useQuery();
	const tabRaw = useRouterState({
		select: (state) => listTabFromSearch(state.location.search),
	});
	const parsedTab = animeListTabSchema.safeParse(tabRaw);
	const onList = pathname === "/app/anime-list" || pathname === "/app/anime-list/";
	const statusTab = parsedTab.success && parsedTab.data !== ANIME_LIST_SEARCH_TAB ? parsedTab.data : "Currently watching";
	const childTab = onList && !searching && parsedTab.data !== ANIME_LIST_SEARCH_TAB ? statusTab : undefined;

	function goToStatus(): void {
		clearListFilterText();
	}

	const watchingActive = childTab === "Currently watching";

	return (
		<>
			<Link to='/app/anime-list' search={{ tab: "Currently watching" }} {...navItemProps(watchingActive)} aria-label={t("nav.currentlyWatching")} onClick={goToStatus}>
				<PlayIcon />
				<span className='flex-1 truncate'>{t("nav.watching")}</span>
				<NavCount value={countsQuery.data?.["Currently watching"]} />
			</Link>
			{otherListStatuses.map((status) => {
				const childActive = childTab === status;
				return (
					<Link key={status} to='/app/anime-list' search={{ tab: status }} {...navItemProps(childActive)} onClick={goToStatus} className={cn(navItemClass, "pl-8.5 text-[13px]")}>
						<span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", otherStatusNav[status].dot)} />
						<span className='flex-1 truncate'>{t(otherStatusNav[status].labelKey)}</span>
						<NavCount value={countsQuery.data?.[status]} />
					</Link>
				);
			})}
		</>
	);
}

function NavLink({
	to,
	labelKey,
	icon: Icon,
	badge,
	active,
}: {
	to: string;
	labelKey: (typeof listItems)[number]["labelKey"] | (typeof toolItems)[number]["labelKey"];
	icon: typeof PlayIcon;
	badge?: number;
	active: boolean;
}) {
	const { t } = useTranslation();
	return (
		<Link to={to} {...navItemProps(active)}>
			<Icon />
			<span className='flex-1 truncate'>{t(labelKey)}</span>
			<NavCount value={badge} />
		</Link>
	);
}

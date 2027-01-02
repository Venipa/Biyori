import { useTranslation } from "@biyori/translations/react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
	ArrowLeftIcon,
	BarChart3Icon,
	CalendarClockIcon,
	CalendarDaysIcon,
	DownloadIcon,
	HardDriveIcon,
	HistoryIcon,
	HomeIcon,
	PlayIcon,
	RssIcon,
	SettingsIcon,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createContext, type ReactElement, type ReactNode, useContext } from "react";
import { desktopRpc } from "@/desktop-rpc";
import type { HideableSidebarPage } from "@/lib/schemas/app-settings";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { PlaybackBar } from "@/mainview/components/app/now-playing/playback-bar";
import { childCopy, sectionCopy } from "@/mainview/components/app/settings/chrome";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/mainview/components/ui/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/mainview/components/ui/popover";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { getLastAppHref, rememberAppHref } from "@/mainview/lib/last-app-page";
import { clearListFilterText, useListFilterText } from "@/mainview/lib/list-filter";
import { settingsSectionHref, settingsSections } from "@/mainview/lib/settings-nav";
import { useUpdateStatus } from "@/mainview/lib/update-status";
import { NAV_RAIL_QUERY, useMediaQuery } from "@/mainview/lib/use-media-query";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import { ANIME_LIST_SEARCH_TAB, animeListTabSchema, listStatusSchema } from "@/shared/list";

const listItems = [
	{ id: "storage", to: "/app/library", labelKey: "nav.storage", icon: HardDriveIcon },
	{ id: "history", to: "/app/history", labelKey: "nav.history", icon: HistoryIcon },
	{ id: "statistics", to: "/app/statistics", labelKey: "nav.statistics", icon: BarChart3Icon },
] as const satisfies readonly { id: HideableSidebarPage; [key: string]: unknown }[];

const toolItems = [
	{ id: "calendar", to: "/app/calendar", labelKey: "nav.calendar", icon: CalendarClockIcon },
	{ id: "seasons", to: "/app/seasons", labelKey: "nav.seasons", icon: CalendarDaysIcon },
	{ id: "torrents", to: "/app/torrents", labelKey: "nav.torrents", icon: RssIcon },
] as const satisfies readonly { id: HideableSidebarPage; [key: string]: unknown }[];

const otherListStatuses = listStatusSchema.options.filter((status) => status !== "Currently watching");

const otherStatusNav = {
	Completed: { labelKey: "nav.completed", dot: "bg-list-completed-foreground" },
	"On hold": { labelKey: "nav.onHold", dot: "bg-list-hold-foreground" },
	Dropped: { labelKey: "nav.dropped", dot: "bg-list-dropped-foreground" },
	"Plan to watch": { labelKey: "nav.planToWatch", dot: "bg-list-planned-foreground" },
} as const satisfies Record<(typeof otherListStatuses)[number], { labelKey: string; dot: string }>;

// midarr's sidebar row states 1:1 (muted text at rest is biyori's); the active row also needs data-active for the pill
const navItemClass =
	"nav-pill flex h-8 w-full items-center gap-2 rounded-md p-2 text-left text-sm text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground focus-visible:bg-foreground/20 active:bg-sidebar-accent active:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 in-data-rail:justify-center in-data-rail:px-0 in-data-rail:[&>span:not([data-rail-show])]:sr-only";

/** True while the sidebar is the narrow-window icon rail. */
const RailContext = createContext(false);

/** In the rail the label is hidden, so the row gets it as a tooltip. */
function RailTip({ label, children }: { label: string; children: ReactElement }) {
	const rail = useContext(RailContext);
	if (!rail) {
		return children;
	}
	return (
		<Tooltip>
			<TooltipTrigger render={children} />
			<TooltipContent side='right'>{label}</TooltipContent>
		</Tooltip>
	);
}

/** Dot that marks an indented (icon-less) row while the labels are hidden. */
const railDot = <span aria-hidden data-rail-show className='hidden size-1.5 shrink-0 rounded-full bg-current in-data-rail:block' />;

function navItemProps(active: boolean) {
	return { "aria-current": active ? ("page" as const) : undefined, "data-active": active ? "" : undefined, className: navItemClass };
}

function NavGroup({ label, children }: { label: string; children: ReactNode }) {
	const rail = useContext(RailContext);
	return (
		<div className='flex flex-col gap-px'>
			{rail ? <div aria-hidden className='mx-auto my-2 w-6 border-t' /> : <p className='px-2.5 pt-3 pb-1 text-[0.6875rem] text-muted-foreground/80'>{label}</p>}
			{children}
		</div>
	);
}

function NavCount({ value }: { value: number | undefined }) {
	return value ? <span className='text-xs text-muted-foreground tabular-nums in-data-active:text-sidebar-accent-foreground'>{value}</span> : null;
}

const layerEase = [0.23, 1, 0.32, 1] as const;

/** Push: settings comes in from the right over the app nav, which slides a little left; back reverses it. */
function layerMotion(reduceMotion: boolean | null, offset: string) {
	const hidden = reduceMotion ? { opacity: 0 } : { x: offset, opacity: offset === "100%" ? 1 : 0 };
	return {
		initial: hidden,
		animate: { x: 0, opacity: 1 },
		exit: hidden,
		transition: { duration: reduceMotion ? 0.12 : 0.22, ease: layerEase },
	};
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
	const hiddenPages = trpc.settings.get.useQuery(undefined, { select: (settings) => settings.hiddenSidebarPages }).data ?? [];
	const utils = trpc.useUtils();
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const hidePage = (id: HideableSidebarPage) => setSettings.mutate({ hiddenSidebarPages: [...hiddenPages, id].toSorted() });
	// only AniList publishes exact air times
	const hasCalendar = trpc.account.status.useQuery().data?.service === "anilist";
	const shownTools = toolItems.filter((item) => !hiddenPages.includes(item.id) && (item.id !== "calendar" || hasCalendar));
	const update = useUpdateStatus();
	const href = useRouterState({ select: (state) => state.location.href });
	const navigate = useNavigate();
	const reduceMotion = useReducedMotion();
	const inSettings = pathname.startsWith("/app/settings");
	const rail = useMediaQuery(NAV_RAIL_QUERY);
	if (!inSettings) {
		rememberAppHref(href);
	}

	return (
		<div data-rail={rail ? "" : undefined} className={cn("relative z-30 h-full min-h-0 shrink-0 overflow-hidden border-r bg-sidebar", rail ? "w-13" : "w-56")}>
			<RailContext value={rail}>
				<AnimatePresence initial={false}>
					{inSettings ? (
						<motion.div key='settings' className='absolute inset-0 flex flex-col gap-1 p-2' {...layerMotion(reduceMotion, "100%")}>
							<RailTip label={t("nav.backToApp")}>
								<button
									type='button'
									className={cn(navItemClass, "shrink-0 font-medium text-foreground")}
									aria-label={t("nav.backToApp")}
									onClick={() => {
										void navigate({ href: getLastAppHref() });
									}}>
									<ArrowLeftIcon />
									<span className='flex-1 truncate'>{t("shell.settings")}</span>
								</button>
							</RailTip>
							<div className='mx-2 my-1 shrink-0 border-t' />
							<ScrollArea className='min-h-0 flex-1'>
								<SettingsNavItems pathname={pathname} />
							</ScrollArea>
						</motion.div>
					) : (
						<motion.nav key='app' aria-label={t("nav.main")} className='absolute inset-0 flex flex-col gap-2 p-2' {...layerMotion(reduceMotion, "-35%")}>
							<ScrollArea className='min-h-0 flex-1'>
								<div className='flex min-h-full flex-col'>
									<NowPlayingNavLink active={pathname === "/app/now-playing"} />
									<NavGroup label={t("nav.library")}>
										<AnimeListNavSection pathname={pathname} />
										{listItems
											.filter((item) => !hiddenPages.includes(item.id))
											.map(({ id, ...item }) => (
												<NavLink key={id} {...item} active={pathname === item.to} badge={id === "history" ? queuedCount : undefined} onHide={() => hidePage(id)} />
											))}
									</NavGroup>
									{shownTools.length > 0 ? (
										<NavGroup label={t("nav.discover")}>
											{shownTools.map(({ id, ...item }) => (
												<NavLink key={id} {...item} active={pathname === item.to} onHide={() => hidePage(id)} />
											))}
										</NavGroup>
									) : null}
									<div className='mt-auto flex flex-col gap-px pt-2'>
										{update.updateAvailable ? (
											<RailTip label={update.remoteVersion ? t("nav.version", { version: update.remoteVersion }) : t("nav.updateAvailable")}>
												<button
													type='button'
													className={navItemClass}
													title={update.updateReady ? t("nav.downloaded") : undefined}
													onClick={() => {
														void desktopRpc.request.openUpdate({});
													}}>
													<DownloadIcon className='size-4 shrink-0' />
													<span className='flex-1 truncate'>{update.remoteVersion ? t("nav.version", { version: update.remoteVersion }) : t("nav.updateAvailable")}</span>
													<span aria-hidden className='size-1.5 rounded-full bg-primary' />
												</button>
											</RailTip>
										) : null}
										<RailTip label={t("shell.settings")}>
											<Link to='/app/settings/services' {...navItemProps(false)}>
												<SettingsIcon />
												<span className='flex-1 truncate'>{t("shell.settings")}</span>
											</Link>
										</RailTip>
									</div>
								</div>
							</ScrollArea>
						</motion.nav>
					)}
				</AnimatePresence>
			</RailContext>
		</div>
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
		offList: { title: string; type: string } | null;
	},
	labels: { movie: string; episode: (episode: number) => string },
): string[] {
	const known = snapshot.match ?? snapshot.offList;
	const title = known?.title ?? snapshot.parsed?.title;
	if (!snapshot.media || !title) {
		return [];
	}
	const lines = [title];
	if (known?.type === "Movie") {
		lines.push(labels.movie);
	} else if (snapshot.parsed?.episode != null) {
		lines.push(labels.episode(snapshot.parsed.episode));
	}
	return lines;
}

/** Last position a connected player reported; kept in memory only, so "Last played" can show where you stopped. */
let lastPlayback: { animeId: number; position: number; duration: number } | null = null;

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
	const known = snapshot?.match ?? snapshot?.offList;
	const coverId = playing ? known?.id : latest.data?.animeId;
	if (playing && snapshot?.match && snapshot.playback) {
		lastPlayback = { animeId: snapshot.match.id, position: snapshot.playback.position, duration: snapshot.playback.duration };
	}
	const stopped = !playing && lastPlayback?.animeId === latest.data?.animeId ? lastPlayback : null;
	const coverUrl = playing ? known?.coverUrl : latest.data?.coverUrl;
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
				{playing && snapshot?.playback ? (
					<PlaybackBar
						className='mt-1 h-0.75'
						position={snapshot.playback.position}
						duration={snapshot.playback.duration}
						mark={snapshot.playback.targetPercent}
						sections={snapshot.playback.sections}
					/>
				) : stopped ? (
					<PlaybackBar className='mt-1 h-0.75' position={stopped.position} duration={stopped.duration} mark={null} stopped />
				) : null}
			</span>
		</>
	) : null;

	const rail = useContext(RailContext);
	return (
		<div className='flex flex-col gap-0.5'>
			<RailTip label={t("nav.home")}>
				<Link to='/app/now-playing' {...navItemProps(active)}>
					<HomeIcon />
					<span className='flex-1 truncate'>{t("nav.home")}</span>
				</Link>
			</RailTip>
			{rail ? null : media && playing ? (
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
	const rail = useContext(RailContext);

	const statusLinks = otherListStatuses.map((status) => {
		const childActive = childTab === status;
		return (
			<Link
				key={status}
				to='/app/anime-list'
				search={{ tab: status }}
				{...navItemProps(childActive)}
				onClick={goToStatus}
				className={cn(navItemClass, rail ? "text-[0.8125rem]" : "pl-8.5 text-[0.8125rem]")}>
				<span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", otherStatusNav[status].dot)} />
				<span className='flex-1 truncate'>{t(otherStatusNav[status].labelKey)}</span>
				<NavCount value={countsQuery.data?.[status]} />
			</Link>
		);
	});

	if (rail) {
		// the statuses don't fit the rail: hovering Watching lists them, and its active pill covers them too
		return (
			<Popover>
				<PopoverTrigger
					openOnHover
					delay={150}
					render={
						<Link to='/app/anime-list' search={{ tab: "Currently watching" }} {...navItemProps(childTab != null)} aria-label={t("nav.currentlyWatching")} onClick={goToStatus}>
							<PlayIcon />
							<span className='flex-1 truncate'>{t("nav.watching")}</span>
						</Link>
					}
				/>
				<PopoverContent side='right' align='start' className='flex w-52 flex-col gap-px p-1'>
					<Link to='/app/anime-list' search={{ tab: "Currently watching" }} {...navItemProps(watchingActive)} onClick={goToStatus}>
						<PlayIcon />
						<span className='flex-1 truncate'>{t("nav.watching")}</span>
						<NavCount value={countsQuery.data?.["Currently watching"]} />
					</Link>
					{statusLinks}
				</PopoverContent>
			</Popover>
		);
	}

	return (
		<>
			<Link to='/app/anime-list' search={{ tab: "Currently watching" }} {...navItemProps(watchingActive)} aria-label={t("nav.currentlyWatching")} onClick={goToStatus}>
				<PlayIcon />
				<span className='flex-1 truncate'>{t("nav.watching")}</span>
				<NavCount value={countsQuery.data?.["Currently watching"]} />
			</Link>
			{statusLinks}
		</>
	);
}

/** Settings sections with the app nav's rows; grouped sections list their pages indented. */
function SettingsNavItems({ pathname }: { pathname: string }) {
	const { t } = useTranslation();
	return (
		<nav aria-label={t("settings.nav.sections")} className='flex flex-col gap-px'>
			{settingsSections.map((item) => {
				const children = "children" in item ? item.children : undefined;
				if (!children?.length) {
					const href = settingsSectionHref(item.id);
					return (
						<RailTip key={item.id} label={sectionCopy(item.id).label}>
							<Link to={href} {...navItemProps(pathname === href)}>
								<item.icon />
								<span className='flex-1 truncate'>{sectionCopy(item.id).label}</span>
							</Link>
						</RailTip>
					);
				}
				// the group row opens its first page itself, so that page gets no row of its own
				const firstHref = settingsSectionHref(item.id, children[0].id);
				return (
					<div key={item.id} className='flex flex-col gap-px'>
						<RailTip label={sectionCopy(item.id).label}>
							<Link to={firstHref} {...navItemProps(pathname === firstHref)}>
								<item.icon />
								<span className='flex-1 truncate'>{sectionCopy(item.id).label}</span>
							</Link>
						</RailTip>
						{children.slice(1).map((child) => {
							const href = settingsSectionHref(item.id, child.id);
							return (
								<RailTip key={child.id} label={childCopy(item.id, child.id).label}>
									<Link to={href} {...navItemProps(pathname === href)} className={cn(navItemClass, "pl-8.5 text-[0.8125rem] in-data-rail:pl-0")}>
										{railDot}
										<span className='flex-1 truncate'>{childCopy(item.id, child.id).label}</span>
									</Link>
								</RailTip>
							);
						})}
					</div>
				);
			})}
		</nav>
	);
}

function NavLink({
	to,
	labelKey,
	icon: Icon,
	badge,
	active,
	onHide,
}: {
	to: string;
	labelKey: (typeof listItems)[number]["labelKey"] | (typeof toolItems)[number]["labelKey"];
	icon: typeof PlayIcon;
	badge?: number;
	active: boolean;
	onHide: () => void;
}) {
	const { t } = useTranslation();
	return (
		<ContextMenu>
			<ContextMenuTrigger>
				<RailTip label={t(labelKey)}>
					<Link to={to} {...navItemProps(active)}>
						<Icon />
						<span className='flex-1 truncate'>{t(labelKey)}</span>
						<NavCount value={badge} />
					</Link>
				</RailTip>
			</ContextMenuTrigger>
			<ContextMenuContent>
				<ContextMenuItem onClick={onHide}>{t("nav.hideFromSidebar")}</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}

import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import type { inferRouterOutputs } from "@trpc/server";
import { isToday, isYesterday, parseISO } from "date-fns";
import { BellIcon, CircleAlertIcon, DownloadIcon, EllipsisIcon, FileQuestionIcon, FolderSearchIcon, ListIcon, PlayIcon, RefreshCwIcon, TvIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ComponentType, type ReactNode, useState } from "react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { WatchConfirmActions } from "@/mainview/components/app/confirm/watch-actions";
import { useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/mainview/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Spinner } from "@/mainview/components/ui/spinner";
import { setActivityPanelOpen } from "@/mainview/lib/activity-panel";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { formatLocalDateTime, formatTimeAgo } from "@/mainview/lib/format-date";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";

export type ActivityItems = inferRouterOutputs<AppRouter>["activity"]["snapshot"]["items"];
type HistoryRow = ActivityItems[number];
type ActivityTarget = NonNullable<HistoryRow["target"]>;
type Tab = "all" | "needs" | "titles" | "errors";

const SOURCE_ICONS: Record<string, ComponentType<{ className?: string }>> = {
	"library-scan": FolderSearchIcon,
	"list-update": ListIcon,
	"anilist-sync": RefreshCwIcon,
	playback: PlayIcon,
	torrent: DownloadIcon,
	"play-next": TvIcon,
	"episode-ready": PlayIcon,
	"watch-confirm": TvIcon,
};

const panelMotion = {
	initial: { opacity: 0, y: -8 },
	animate: { opacity: 1, y: 0 },
	exit: { opacity: 0, y: -8 },
	transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] },
} as const;

/** Waiting on the user: every failure and an unrecognised file; they stay pinned until handled or dismissed. */
export function activityNeedsUser(row: Pick<HistoryRow, "status" | "target">): boolean {
	return row.status === "error" || row.target?.action === "pickTitle";
}

/** A title AniList just added that relates to the list: it never lights the bell. */
export function isNewTitle(row: Pick<HistoryRow, "source">): boolean {
	return row.source === "anilist-new-title";
}

function PlanToWatch({ animeId }: { animeId: number }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const listed = trpc.anime.listed.useQuery(undefined, { select: (rows) => rows.some((row) => row.id === animeId) }).data;
	const add = trpc.anilist.addFromSearch.useMutation();
	if (listed || add.isSuccess) {
		return <span className='text-[0.6875rem] text-muted-foreground'>{t("shell.activityOnYourList")}</span>;
	}
	return (
		<Button
			variant='link'
			size='xs'
			className='h-5 px-1.5 text-[0.6875rem]'
			disabled={listed === undefined}
			loading={add.isPending}
			onClick={() => {
				void add.mutateAsync({ mediaId: animeId, status: "Plan to watch" }).then(() => invalidateAnimeQueries(utils, "added", animeId));
			}}>
			{t("nav.planToWatch")}
		</Button>
	);
}

function RowArt({ source, animeId, error, unknown }: { source: string; animeId?: number; error?: boolean; unknown?: boolean }) {
	if (animeId != null) {
		return <AnimeCover id={animeId} alt='' lazy className='aspect-2/3 w-7 shrink-0 overflow-hidden rounded-sm bg-muted' />;
	}
	const Icon = error ? CircleAlertIcon : unknown ? FileQuestionIcon : (SOURCE_ICONS[source] ?? BellIcon);
	return (
		<span className={cn("flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-muted-foreground", error && "bg-destructive/10 text-destructive")}>
			<Icon className='size-3.5' />
		</span>
	);
}

function dayGroup(createdAt: string): "today" | "yesterday" | "earlier" {
	const date = parseISO(createdAt);
	return isToday(date) ? "today" : isYesterday(date) ? "yesterday" : "earlier";
}

function SectionLabel({ tone, children }: { tone?: "needs"; children: ReactNode }) {
	return (
		<p className={cn("flex items-center gap-1.5 px-3 pt-2 pb-1 text-[0.625rem] font-medium tracking-wide text-muted-foreground uppercase", tone === "needs" && "text-amber-500")}>
			{tone === "needs" ? <span className='size-1.5 rounded-full bg-amber-500' /> : null}
			{children}
		</p>
	);
}

/** Runs a row's main action; a row that was waiting on the user is cleared once acted on. */
function useActivityActions(onDismiss: (id?: string) => void) {
	const navigate = useNavigate();
	const animeInfo = useAnimeInfoNav();
	const playEpisode = trpc.library.playEpisode.useMutation();
	const sync = trpc.anilist.sync.useMutation();
	function go(to: "/app/now-playing" | "/app/settings/services" | "/app/torrents" | "/app/settings/library"): void {
		setActivityPanelOpen(false);
		void navigate({ to });
	}
	function openTitle(animeId: number): void {
		setActivityPanelOpen(false);
		animeInfo.open({ id: animeId, infoTab: "main" });
	}
	function run(row: HistoryRow, target: ActivityTarget): void {
		switch (target.action) {
			case "play":
				if (target.animeId != null && target.episode != null) {
					void playEpisode.mutateAsync({ animeId: target.animeId, episode: target.episode });
				}
				break;
			case "openTitle":
				if (target.animeId != null) {
					openTitle(target.animeId);
				}
				break;
			case "pickTitle":
				go("/app/now-playing");
				break;
			case "retrySync":
				void sync.mutateAsync();
				break;
			case "signIn":
				go("/app/settings/services");
				break;
			case "openTorrents":
				go("/app/torrents");
				break;
			case "librarySettings":
				go("/app/settings/library");
				break;
		}
		if (activityNeedsUser(row)) {
			onDismiss(row.id);
		}
	}
	return { run, openTitle, busy: playEpisode.isPending || sync.isPending };
}

function ActionLabel({ target }: { target: ActivityTarget }) {
	const { t } = useTranslation();
	switch (target.action) {
		case "play":
			return target.episode != null ? t("shell.activityPlayEpisode", { episode: target.episode }) : t("shell.activityPlay");
		case "openTitle":
			return t("shell.activityOpenTitle");
		case "pickTitle":
			return t("shell.activityPickTitle");
		case "retrySync":
			return t("shell.activityRetry");
		case "signIn":
			return t("shell.activitySignIn");
		case "openTorrents":
			return t("shell.activityOpenTorrents");
		default:
			return t("shell.activityLibrarySettings");
	}
}

function ActivityRow({ row, unread, actions, onDismiss }: { row: HistoryRow; unread: boolean; actions: ReturnType<typeof useActivityActions>; onDismiss: (id?: string) => void }) {
	const { t } = useTranslation();
	const target = row.target;
	const error = row.status === "error";
	const subtitle = row.body?.trim() ? row.body : null;
	const animeId = target?.animeId;
	// one list for the ⋯ button and the right-click menu
	const menu = [
		...(animeId != null ? [{ key: "open", label: t("shell.activityOpenTitle"), run: () => actions.openTitle(animeId) }] : []),
		{ key: "copy", label: t("shell.activityCopyDetails"), run: () => void navigator.clipboard.writeText(subtitle ? `${row.title}\n${subtitle}` : row.title) },
		{ key: "dismiss", label: t("shell.dismiss"), run: () => onDismiss(row.id) },
	];
	return (
		<ContextMenu>
			<ContextMenuTrigger
				render={
					<div
						className='group mx-1 flex cursor-default items-start gap-2.5 rounded-md px-2 py-1.5 select-text hover:bg-primary/5 data-popup-open:bg-primary/5'
						title={formatLocalDateTime(row.createdAt)}
					/>
				}>
				{animeId != null ? (
					<button
						type='button'
						className='shrink-0 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring'
						aria-label={t("shell.activityOpenTitle")}
						onClick={() => actions.openTitle(animeId)}>
						<RowArt source={row.source} animeId={animeId} />
					</button>
				) : (
					<RowArt source={row.source} error={error} unknown={target?.action === "pickTitle"} />
				)}
				<div className='flex min-w-0 flex-1 flex-col gap-0.5'>
					<div className='flex min-w-0 items-center gap-2'>
						{unread ? <span className='size-1.5 shrink-0 rounded-full bg-primary' aria-label={t("shell.activityNew")} /> : null}
						{animeId != null ? (
							<button
								type='button'
								className={cn("min-w-0 flex-1 truncate text-left text-xs hover:underline", error ? "text-destructive" : "text-foreground")}
								onClick={() => actions.openTitle(animeId)}>
								{row.title}
							</button>
						) : (
							<p className={cn("min-w-0 flex-1 truncate text-xs", error ? "text-destructive" : "text-foreground")}>{row.title}</p>
						)}
						<span className='relative shrink-0 text-[0.6875rem] text-muted-foreground'>
							<span className='group-hover:invisible group-has-data-popup-open:invisible'>{formatTimeAgo(row.createdAt)}</span>
							{/* overlaid so hover never changes the row height */}
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											variant='ghost'
											size='icon-xs'
											className='absolute top-1/2 right-0 hidden size-5 -translate-y-1/2 group-hover:inline-flex data-popup-open:inline-flex'
											aria-label={t("shell.activityMore")}
										/>
									}>
									<EllipsisIcon />
								</DropdownMenuTrigger>
								<DropdownMenuContent align='end' className='min-w-40'>
									{menu.map((item) => (
										<DropdownMenuItem key={item.key} onClick={item.run}>
											{item.label}
										</DropdownMenuItem>
									))}
								</DropdownMenuContent>
							</DropdownMenu>
						</span>
					</div>
					{subtitle ? <p className='truncate text-[0.6875rem] text-muted-foreground'>{subtitle}</p> : null}
					{target ? (
						<div className='-ml-1.5 flex items-center gap-1.5'>
							<Button variant='link' size='xs' className='h-5 px-1.5 text-[0.6875rem]' disabled={actions.busy} onClick={() => actions.run(row, target)}>
								<ActionLabel target={target} />
							</Button>
							{isNewTitle(row) && animeId != null ? <PlanToWatch animeId={animeId} /> : null}
						</div>
					) : null}
				</div>
			</ContextMenuTrigger>
			<ContextMenuContent className='min-w-40'>
				{menu.map((item) => (
					<ContextMenuItem key={item.key} onClick={item.run}>
						{item.label}
					</ContextMenuItem>
				))}
			</ContextMenuContent>
		</ContextMenu>
	);
}

function LiveRow({ source, title, body, trailing }: { source: string; title: string; body?: string; trailing?: ReactNode }) {
	const { t } = useTranslation();
	return (
		<div className='mx-1 flex cursor-default items-start gap-2.5 rounded-md px-2 py-1.5'>
			<RowArt source={source} />
			<div className='flex min-w-0 flex-1 flex-col gap-0.5'>
				<div className='flex min-w-0 items-center gap-2'>
					<p className='min-w-0 flex-1 truncate text-xs text-foreground'>{title}</p>
					{trailing ? null : <Spinner size='xs' color='foreground' className='shrink-0' aria-label={t("shell.statusInProgress")} />}
				</div>
				{body?.trim() ? <p className='truncate text-[0.6875rem] text-muted-foreground'>{body}</p> : null}
				{trailing}
			</div>
		</div>
	);
}

export function ActivityCenterPanel({
	open,
	live,
	items,
	seenAt,
	pending,
	showPending,
	confirmPending,
	onSkip,
	onUpdate,
	onDismiss,
}: {
	open: boolean;
	live: Array<{ source: string; title: string; body?: string }>;
	items: HistoryRow[];
	/** the last look before this opening: newer rows get the unread dot */
	seenAt: string;
	pending: { title: string; episode: number } | null;
	showPending: boolean;
	confirmPending: boolean;
	onSkip: () => void;
	onUpdate: () => void;
	onDismiss: (id?: string) => void;
}) {
	const { t } = useTranslation();
	const [tab, setTab] = useState<Tab>("all");
	const tabs: Tab[] = useActiveService() === "anilist" ? ["all", "needs", "titles", "errors"] : ["all", "needs", "errors"];
	const actions = useActivityActions(onDismiss);
	const needs = items.filter(activityNeedsUser);
	const needsCount = needs.length + (showPending && pending ? 1 : 0);
	const rest = items.filter((row) => !activityNeedsUser(row));
	const shownNeeds = tab === "errors" ? needs.filter((row) => row.status === "error") : tab === "titles" ? [] : needs;
	const shownRest = tab === "all" ? rest : tab === "titles" ? rest.filter(isNewTitle) : [];
	const shownPending = showPending && (tab === "all" || tab === "needs") ? pending : null;
	const groups = Map.groupBy(shownRest, (row) => dayGroup(row.createdAt));
	const showLive = tab === "all";
	const empty = shownNeeds.length === 0 && shownRest.length === 0 && (!showLive || live.length === 0) && !shownPending;
	const subtitle =
		needsCount > 0 ? t("shell.activityNeedsCount", { count: needsCount }) : live.length > 0 ? t("shell.inProgress", { count: live.length }) : t("shell.sevenDayHistory");
	const row = (item: HistoryRow) => (
		<ActivityRow key={item.id} row={item} unread={seenAt !== "" && (item.target?.arrivedAt ?? item.createdAt) > seenAt} actions={actions} onDismiss={onDismiss} />
	);

	return (
		<div className='pointer-events-none fixed top-(--app-toolbar-height) right-0 z-50 overflow-hidden'>
			<AnimatePresence>
				{open ? (
					<motion.div
						key='activity-center'
						data-activity-root
						role='dialog'
						aria-label={t("shell.activity")}
						className='pointer-events-auto flex max-h-[min(36rem,calc(100dvh-7rem))] w-[min(26rem,100vw)] cursor-default flex-col overflow-hidden rounded-t-none rounded-b-xl border border-t-0 bg-card/80 shadow-lg backdrop-blur-md'
						initial={panelMotion.initial}
						animate={panelMotion.animate}
						exit={panelMotion.exit}
						transition={panelMotion.transition}>
						<div className='flex shrink-0 items-center gap-2 border-b px-3 py-2'>
							<div className='flex min-w-0 flex-1 flex-col gap-0.5'>
								<p className='truncate text-xs font-medium'>{t("shell.activity")}</p>
								<p className='truncate text-[0.6875rem] text-muted-foreground'>{subtitle}</p>
							</div>
							{items.length > 0 ? (
								<Button variant='link' size='xs' className='text-muted-foreground' onClick={() => onDismiss()}>
									{t("shell.clearAll")}
								</Button>
							) : null}
						</div>
						<div className='flex shrink-0 gap-1 border-b px-2 py-1.5' role='tablist'>
							{tabs.map((value) => (
								<button
									key={value}
									type='button'
									role='tab'
									aria-selected={tab === value}
									className={cn("rounded-md px-2 py-0.5 text-[0.6875rem] text-muted-foreground hover:text-foreground", tab === value && "bg-muted text-foreground")}
									onClick={() => setTab(value)}>
									{t(`shell.activityTab_${value}`)}
									{value === "needs" && needsCount > 0 ? <span className='ml-1 font-semibold text-primary'>{needsCount}</span> : null}
								</button>
							))}
						</div>
						<ScrollArea className='min-h-0 overflow-hidden' viewportClassName='max-h-[28rem] overflow-y-auto'>
							{empty ? (
								<p className='px-3 py-3 text-xs text-muted-foreground'>
									{t(tab === "all" ? "shell.nothingYet" : tab === "titles" ? "shell.activityNoNewTitles" : "shell.activityAllClear")}
								</p>
							) : (
								<div className='flex flex-col pb-1'>
									{shownPending || shownNeeds.length > 0 ? <SectionLabel tone='needs'>{t("shell.activityTab_needs")}</SectionLabel> : null}
									{shownPending ? (
										<LiveRow
											source='watch-confirm'
											title={t("shell.updateNamed", { name: shownPending.title })}
											body={t("shell.updateToEpisode", { episode: shownPending.episode })}
											trailing={<WatchConfirmActions size='xs' disabled={confirmPending} onSkip={onSkip} onUpdate={onUpdate} />}
										/>
									) : null}
									{shownNeeds.map(row)}
									{showLive && live.length > 0 ? <SectionLabel>{t("shell.now")}</SectionLabel> : null}
									{showLive ? live.map((item) => <LiveRow key={item.source} source={item.source} title={item.title} body={item.body} />) : null}
									{(["today", "yesterday", "earlier"] as const).map((group) => {
										const rows = groups.get(group);
										if (!rows) {
											return null;
										}
										return (
											<div key={group} className='flex flex-col'>
												<SectionLabel>{t(`shell.${group}`)}</SectionLabel>
												{rows.map(row)}
											</div>
										);
									})}
								</div>
							)}
						</ScrollArea>
					</motion.div>
				) : null}
			</AnimatePresence>
		</div>
	);
}

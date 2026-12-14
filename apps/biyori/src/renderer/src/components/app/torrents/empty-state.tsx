import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { DownloadIcon, PauseIcon, TriangleAlertIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { ChevronScroller } from "@/mainview/components/app/shared/chevron-scroller";
import { Button } from "@/mainview/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/mainview/components/ui/empty";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { buildAiringSoon } from "@/mainview/lib/now-playing-idle";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const RAIL_LIMIT = 8;

/** Only the controls scale; text and posters stay the same. */
const CONTROL_SIZES = {
	sm: { button: "sm", icon: "icon-sm", iconClass: "", chip: "px-2 py-0.5 text-xs" },
	default: { button: "lg", icon: "icon-lg", iconClass: "[&_svg:not([class*='size-'])]:size-5", chip: "px-3 py-1 text-sm" },
} as const;

export type TorrentsEmptySize = keyof typeof CONTROL_SIZES;

function feedHost(url: string): string {
	try {
		return new URL(url).host.replace(/^www\./, "");
	} catch {
		return url;
	}
}

function Chip({ className, children }: { className: string; children: ReactNode }) {
	return <span className={cn("rounded-full border text-muted-foreground", className)}>{children}</span>;
}

type RailItem = { animeId: number; title: string; coverUrl?: string; nextEpisode: number; day: string };

/** Posters in one row; chevrons on the edges instead of a scrollbar (same as CategoryNav). */
function PosterRail({ items, iconSize, iconClass, onOpen }: { items: RailItem[]; iconSize: "icon-sm" | "icon-lg"; iconClass: string; onOpen: (item: RailItem) => void }) {
	const { t } = useTranslation();
	return (
		<ChevronScroller className='w-full max-w-2xl' arrowTop='top-[38%]' iconSize={iconSize} iconClass={iconClass}>
			<ul className='flex w-max min-w-full justify-center gap-3'>
				{items.map((item) => (
					<li key={item.animeId} className='w-28 shrink-0'>
						<button
							type='button'
							className='flex w-full flex-col gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
							onClick={() => onOpen(item)}>
							<AnimeCover id={item.animeId} coverUrl={item.coverUrl} alt='' lazy className='aspect-2/3 w-full overflow-hidden rounded-md bg-muted' />
							<span className='truncate text-xs font-medium'>{item.title}</span>
							<span className='line-clamp-2 text-[0.6875rem] text-muted-foreground'>{t("torrents.nextEpisodeDay", { episode: item.nextEpisode, day: item.day })}</span>
						</button>
					</li>
				))}
			</ul>
		</ChevronScroller>
	);
}

/** The torrents page with no rows: says why it is empty and what will show up next. */
export function TorrentsEmptyState({ size = "default" }: { size?: TorrentsEmptySize }): ReactElement | null {
	const controls = CONTROL_SIZES[size];
	const { t } = useTranslation();
	const navigate = useNavigate();
	const animeInfo = useAnimeInfoNav();
	const utils = trpc.useUtils();
	const settings = trpc.settings.get.useQuery().data;
	const listed = trpc.anime.listed.useQuery().data;
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (next) => {
			utils.settings.get.setData(undefined, next);
		},
	});
	const refresh = trpc.torrents.refresh.useMutation({
		onSuccess: (next) => {
			utils.torrents.list.setData(undefined, next);
		},
	});
	if (!settings) {
		return null;
	}
	const openSettings = () => void navigate({ to: "/app/settings/torrents/general" });
	const checkNow = (
		<Button size={controls.button} disabled={refresh.isPending} onClick={() => void refresh.mutateAsync()}>
			{t("torrents.checkNow")}
		</Button>
	);

	if (!settings.rssFeedUrl) {
		return (
			<Empty>
				<EmptyHeader>
					<EmptyMedia variant='icon'>
						<TriangleAlertIcon />
					</EmptyMedia>
					<EmptyTitle>{t("torrents.noFeedTitle")}</EmptyTitle>
					<EmptyDescription>{t("torrents.noFeedDescription")}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent>
					<Button size={controls.button} onClick={openSettings}>
						{t("torrents.addFeed")}
					</Button>
				</EmptyContent>
			</Empty>
		);
	}

	if (!settings.checkTorrentsAutomatically) {
		return (
			<Empty>
				<EmptyHeader>
					<EmptyMedia variant='icon'>
						<PauseIcon />
					</EmptyMedia>
					<EmptyTitle>{t("torrents.checksOff")}</EmptyTitle>
					<EmptyDescription>{t("torrents.checksOffDescription")}</EmptyDescription>
				</EmptyHeader>
				<EmptyContent className='flex-row justify-center'>
					<Button size={controls.button} disabled={setSettings.isPending} onClick={() => void setSettings.mutateAsync({ checkTorrentsAutomatically: true })}>
						{t("torrents.turnOnChecks")}
					</Button>
					<Button variant='link' size={controls.button} disabled={refresh.isPending} onClick={() => void refresh.mutateAsync()}>
						{t("torrents.checkOnceNow")}
					</Button>
				</EmptyContent>
			</Empty>
		);
	}

	// the episodes a torrent could show up for next: watching titles airing within a week
	const watching = (listed ?? []).filter((row) => row.status === "Currently watching");
	const next = buildAiringSoon(watching, new Set(), Date.now())
		.flatMap((group) => group.items.map((item) => ({ ...item, day: group.label })))
		.slice(0, RAIL_LIMIT);
	const filters = settings.torrentFilterEnabled ? settings.torrentFilters.filter((filter) => filter.enabled).length : 0;

	return (
		<Empty>
			<EmptyHeader className='max-w-md'>
				{next.length === 0 ? (
					<EmptyMedia variant='icon'>
						<DownloadIcon />
					</EmptyMedia>
				) : null}
				<EmptyTitle>{t("torrents.noTorrents")}</EmptyTitle>
				<EmptyDescription>{next.length > 0 ? t("torrents.watchingFor") : t("torrents.emptyDescription")}</EmptyDescription>
			</EmptyHeader>
			{next.length > 0 ? (
				<PosterRail
					items={next}
					iconSize={controls.icon}
					iconClass={controls.iconClass}
					onOpen={(item) => animeInfo.open({ id: item.animeId, infoTab: "main", title: item.title, coverUrl: item.coverUrl })}
				/>
			) : null}
			<div className='flex flex-wrap justify-center gap-1.5'>
				<Chip className={controls.chip}>{t("torrents.feedChip", { host: feedHost(settings.rssFeedUrl) })}</Chip>
				<Chip className={controls.chip}>{t("torrents.filtersChip", { count: filters })}</Chip>
				<Chip className={controls.chip}>{t("torrents.intervalChip", { minutes: settings.torrentCheckIntervalMinutes })}</Chip>
			</div>
			<EmptyContent className='flex-row justify-center'>
				{checkNow}
				<Button variant='link' size={controls.button} onClick={openSettings}>
					{t("torrents.torrentSettings")}
				</Button>
			</EmptyContent>
		</Empty>
	);
}

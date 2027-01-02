import { useTranslation } from "@biyori/translations/react";
import { Link } from "@tanstack/react-router";
import { addDays, startOfDay } from "date-fns";
import type { ReactNode } from "react";
import { z } from "zod";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ContinueHero, ContinueRow, ContinueWatchingEmpty } from "@/mainview/components/app/now-playing/continue-card";
import { DayStrip } from "@/mainview/components/app/now-playing/day-strip";
import { MatchedPlayback } from "@/mainview/components/app/now-playing/matched";
import { OffListPlayback } from "@/mainview/components/app/now-playing/off-list";
import { NowPlayingSkeleton } from "@/mainview/components/app/now-playing/skeleton";
import { UnrecognizedPlayback } from "@/mainview/components/app/now-playing/unrecognized";
import { airingCaption, continueFromShow } from "@/mainview/components/app/now-playing/utils";
import { Button } from "@/mainview/components/ui/button";
import { dayKey, daysFrom, episodesByDay } from "@/mainview/lib/airing-calendar";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { formatAiringDayLabel } from "@/mainview/lib/format-date";
import { buildContinueWatching, CONTINUE_WATCHING_LIMIT, type ContinueWatchingItem } from "@/mainview/lib/now-playing-idle";
import { useAiring } from "@/mainview/lib/use-airing";
import { useNow } from "@/mainview/lib/use-now";
import { useStoredState } from "@/mainview/lib/use-stored-state";
import { useWidthRem } from "@/mainview/lib/use-width-rem";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export function NowPlayingPage() {
	const query = trpc.media.nowPlaying.useQuery();
	const snapshot = query.data;

	if (query.isPending && !snapshot) {
		return <NowPlayingSkeleton />;
	}

	if (!snapshot?.media) {
		return <IdleNowPlaying />;
	}

	return (
		<ScrollArea gutter={false} className='h-full'>
			{snapshot.unrecognized || !snapshot.match ? (
				<div className='flex w-full max-w-6xl flex-col gap-6 px-6 py-5 pb-10'>
					{snapshot.offList ? (
						<OffListPlayback key={`${snapshot.media.filePath ?? snapshot.media.title}|${snapshot.offList.id}`} snapshot={snapshot} offList={snapshot.offList} />
					) : (
						<UnrecognizedPlayback snapshot={snapshot} />
					)}
				</div>
			) : (
				<MatchedPlayback snapshot={snapshot} />
			)}
		</ScrollArea>
	);
}

/** From this width (rem) Up next sits beside the hero; below it everything is one column. */
const SIDE_BY_SIDE = 69;
const WEEK = 7;
/** Shows listed under Up next in one column before "Show all". */
const UP_NEXT_SHORT = 4;

/** Days that fit side by side without cutting every title. */
const stripDays = (width: number): number => (width >= 66 ? WEEK : width >= 47 ? 5 : 3);

function IdleNowPlaying() {
	const playsQuery = trpc.history.recentPlays.useQuery();
	const listedQuery = trpc.anime.listed.useQuery();
	const settingsQuery = trpc.settings.get.useQuery();
	const accountQuery = trpc.account.status.useQuery();
	const playNext = trpc.library.playNext.useMutation();
	const animeInfo = useAnimeInfoNav();
	const { t } = useTranslation();
	const [olderShown, setOlderShown] = useSessionCount("nowPlaying.olderShown");
	const [pageRef, width] = useWidthRem();
	const now = useNow();
	function playContinue(item: ContinueWatchingItem): void {
		void playNext.mutateAsync({ animeId: item.animeId });
	}
	function openItem(item: ContinueWatchingItem): void {
		animeInfo.open({ id: item.animeId, infoTab: "main" });
	}
	const listed = listedQuery.data ?? [];
	// MAL and Kitsu have no exact air times, so their Home has no days to show
	const hasSchedule = accountQuery.data?.service === "anilist";
	const today = startOfDay(now);
	const unfinished = listed.filter((row) => row.status !== "Completed" && row.status !== "Dropped");
	const { airing } = useAiring({ from: today, to: addDays(today, WEEK) }, unfinished, hasSchedule);
	const byDay = hasSchedule ? episodesByDay(airing, unfinished, now) : new Map<string, never>();
	const week = daysFrom(today, WEEK).map((date) => ({ date, episodes: byDay.get(dayKey(date)) ?? [] }));
	const upcoming = week.flatMap((day) => day.episodes).filter((item) => item.airsAt.getTime() > now);

	const staleDays = settingsQuery.data?.continueWatchingStaleDays ?? 30;
	const continueWatching = buildContinueWatching(playsQuery.data?.plays ?? [], listed, now, staleDays * 24 * 60 * 60 * 1000, settingsQuery.data?.continueWatchingPlanned ?? false);
	const watchedLastWeek = playsQuery.data?.watchedLastWeek ?? 0;
	const playedAt = new Map<number, number>();
	for (const play of playsQuery.data?.plays ?? []) {
		const at = play.playedAt ? Date.parse(play.playedAt) : Number.NaN;
		if (!playedAt.has(play.animeId) && !Number.isNaN(at)) {
			playedAt.set(play.animeId, at);
		}
	}
	// with nothing to continue the hero shows the next episode to air, and without one the first older show
	const [current, ...upNext] = [...continueWatching.recent, ...continueWatching.earlier];
	const next = current ? undefined : upcoming[0];
	const hero = current ?? (next ? undefined : continueWatching.older[0]);
	const older = hero && hero === continueWatching.older[0] ? continueWatching.older.slice(1) : continueWatching.older;
	const stats = [
		{ value: watchedLastWeek, label: t("nowPlaying.statWatchedLastWeek", { count: watchedLastWeek }) },
		{ value: listed.filter((row) => row.status === "Currently watching").length, label: t("nowPlaying.statWatching") },
		...(hasSchedule ? [{ value: new Set(upcoming.map((item) => item.show.id)).size, label: t("nowPlaying.statAiring") }] : []),
		{ value: continueWatching.older.length, label: t("nowPlaying.statWaiting", { days: staleDays, count: staleDays }) },
	];

	if ((playsQuery.isPending && !playsQuery.data) || (listedQuery.isPending && !listedQuery.data) || accountQuery.isPending) {
		return <NowPlayingSkeleton />;
	}

	if (!hero && !next) {
		return (
			<div className='flex h-full items-center justify-center p-4'>
				<ContinueWatchingEmpty className='min-h-64 w-full max-w-2xl' description={t("nowPlaying.waitingDescription")}>
					<Button nativeButton={false} render={<Link to='/app/anime-list' search={{ tab: "Plan to watch" }} />}>
						{t("nav.planToWatch")}
					</Button>
					<Button nativeButton={false} variant='secondary' render={<Link to='/app/seasons' />}>
						{t("nowPlaying.browseSeasons")}
					</Button>
				</ContinueWatchingEmpty>
			</div>
		);
	}

	const beside = width >= SIDE_BY_SIDE && upNext.length > 0;
	const days = week.slice(0, stripDays(width));
	const showDays = days.some((day) => day.episodes.length > 0);
	// with nothing below (often on MAL and Kitsu, which have no days) the list has the room to show every title
	const fullList = !showDays && older.length === 0;
	// it grows with the page so a wide one does not crop the banner to a thin strip
	const heroHeight = beside ? "min-h-[clamp(15.625rem,19cqw,23rem)]" : "min-h-[clamp(15.625rem,17cqw,24rem)]";
	return (
		<ScrollArea gutter={false} className='h-full' viewportClassName='px-6 pb-8'>
			<div ref={pageRef} className='@container flex w-full flex-col gap-6'>
				<header className='pt-5'>
					<h1 className='sr-only'>{t("nowPlaying.idleTitle")}</h1>
					<dl className='flex flex-wrap gap-x-8 gap-y-3 border-b pb-3'>
						{stats.map((stat) => (
							<div key={stat.label} className='flex flex-col-reverse'>
								<dt className='text-sm text-muted-foreground'>{stat.label}</dt>
								<dd className='text-xl font-semibold tabular-nums'>{stat.value}</dd>
							</div>
						))}
					</dl>
				</header>
				<div className={cn("grid gap-x-8 gap-y-6", fullList && "items-start", beside && "grid-cols-[minmax(0,1fr)_clamp(21rem,25cqw,30rem)]")}>
					{hero ? (
						<ContinueHero
							item={hero}
							className={heroHeight}
							bannerUrl={listed.find((row) => row.id === hero.animeId)?.bannerUrl}
							playedAt={playedAt.get(hero.animeId)}
							disabled={playNext.isPending}
							onPlay={() => playContinue(hero)}
							onEdit={() => animeInfo.open({ id: hero.animeId, infoTab: "list" })}
						/>
					) : next ? (
						<ContinueHero
							item={{ ...continueFromShow(next.show), nextEpisode: next.episode, nextAiringAt: next.airsAt.toISOString() }}
							className={heroHeight}
							bannerUrl={listed.find((row) => row.id === next.show.id)?.bannerUrl}
							airing={`${formatAiringDayLabel(next.airsAt, today)} · ${airingCaption(next.episode, next.airsAt)}`}
							onPlay={() => {}}
							onEdit={() => animeInfo.open({ id: next.show.id, infoTab: "list" })}
						/>
					) : null}
					{upNext.length > 0 ? (
						<UpNext items={upNext} beside={beside} full={fullList} playedAt={playedAt} disabled={playNext.isPending} onOpen={openItem} onPlay={playContinue} />
					) : null}
				</div>
				{showDays ? (
					<IdleSection
						title={t("nowPlaying.nextDays", { count: days.length })}
						action={
							<Link to='/app/calendar' className='font-normal text-muted-foreground hover:text-foreground hover:underline'>
								{t("nowPlaying.openCalendar")}
							</Link>
						}>
						<DayStrip days={days} now={now} />
					</IdleSection>
				) : null}
				{older.length > 0 ? (
					<IdleSection title={t("nowPlaying.olderThan", { days: staleDays, count: staleDays })}>
						<ul className='grid grid-cols-[repeat(auto-fit,minmax(min(100%,22.5rem),1fr))] gap-x-8'>
							{older.slice(0, olderShown).map((item) => (
								<ContinueRow key={item.animeId} item={item} variant='older' disabled={playNext.isPending} onOpen={() => openItem(item)} onPlay={() => playContinue(item)} />
							))}
						</ul>
						<LoadMore remaining={older.length - olderShown} onClick={() => setOlderShown((n) => n + CONTINUE_WATCHING_LIMIT)} />
					</IdleSection>
				) : null}
			</div>
		</ScrollArea>
	);
}

/** Beside the hero it is as tall as the hero and scrolls, or shows everything with `full`; in one column it is short until "Show all". */
function UpNext({
	items,
	beside,
	full,
	playedAt,
	disabled,
	onOpen,
	onPlay,
}: {
	items: ContinueWatchingItem[];
	beside: boolean;
	full: boolean;
	playedAt: ReadonlyMap<number, number>;
	disabled: boolean;
	onOpen: (item: ContinueWatchingItem) => void;
	onPlay: (item: ContinueWatchingItem) => void;
}) {
	const { t } = useTranslation();
	const [all, setAll] = useStoredState(sessionStorage, "nowPlaying.upNextAll", z.boolean(), false);
	const rows = (shown: ContinueWatchingItem[]) => (
		<ul className='flex flex-col'>
			{shown.map((item) => (
				<ContinueRow
					key={item.animeId}
					item={item}
					variant={beside ? "up-next-narrow" : "up-next"}
					playedAt={playedAt.get(item.animeId)}
					disabled={disabled}
					onOpen={() => onOpen(item)}
					onPlay={() => onPlay(item)}
				/>
			))}
		</ul>
	);
	if (!beside) {
		return (
			<IdleSection
				title={t("nowPlaying.upNext")}
				action={
					items.length > UP_NEXT_SHORT ? (
						<button type='button' className='font-normal text-muted-foreground hover:text-foreground hover:underline' aria-expanded={all} onClick={() => setAll(!all)}>
							{all ? t("nowPlaying.showFewer") : t("nowPlaying.showAll", { count: items.length })}
						</button>
					) : null
				}>
				{rows(all ? items : items.slice(0, UP_NEXT_SHORT))}
			</IdleSection>
		);
	}
	return (
		<section className='relative'>
			<div className={cn("flex flex-col", !full && "absolute inset-0")}>
				{/* the letters start 5px below their line box: pulled up, they meet the top edge of the hero */}
				<h2 className='-mt-[5px] mb-2 border-b pb-2 text-sm font-medium'>{t("nowPlaying.upNext")}</h2>
				{full ? (
					rows(items)
				) : (
					// whole rows only (4.125rem each), so at rest none is cut off; the scrollbar stays visible to tell that there is more
					<ScrollArea className='h-auto max-h-[round(down,100%-2rem,4.125rem)] min-h-0 flex-1 **:data-[slot=scroll-area-scrollbar]:opacity-100'>{rows(items)}</ScrollArea>
				)}
			</div>
		</section>
	);
}

const shownCountSchema = z.number().int().positive();

/** Shown-count that survives view switches; sessionStorage clears on app restart. */
function useSessionCount(key: string) {
	return useStoredState(sessionStorage, key, shownCountSchema, CONTINUE_WATCHING_LIMIT);
}

function LoadMore({ remaining, onClick }: { remaining: number; onClick: () => void }) {
	const { t } = useTranslation();
	if (remaining <= 0) {
		return null;
	}
	return (
		<Button variant='outline' size='sm' className='self-start' onClick={onClick}>
			{t("nowPlaying.loadMore")}
		</Button>
	);
}

/** Plain section on the window: sticky title with a hairline, no card. */
function IdleSection({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
	return (
		<section className='flex min-w-0 flex-col gap-3'>
			<div className='sticky top-0 z-10 -mx-1 flex justify-between gap-4 border-b bg-background/95 px-1 py-2 text-sm backdrop-blur-sm'>
				<h2 className='font-medium'>{title}</h2>
				{action}
			</div>
			{children}
		</section>
	);
}

import { useTranslation } from "@biyori/translations/react";
import type { ReactNode } from "react";
import { z } from "zod";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { ContinueHero, ContinueRow, ContinueWatchingEmpty } from "@/mainview/components/app/now-playing/continue-card";
import { MatchedPlayback } from "@/mainview/components/app/now-playing/matched";
import { OffListPlayback } from "@/mainview/components/app/now-playing/off-list";
import { NowPlayingSkeleton } from "@/mainview/components/app/now-playing/skeleton";
import { UnrecognizedPlayback } from "@/mainview/components/app/now-playing/unrecognized";
import { airingCaption } from "@/mainview/components/app/now-playing/utils";
import { Button } from "@/mainview/components/ui/button";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { buildAiringSoon, buildContinueWatching, buildUpcoming, CONTINUE_WATCHING_LIMIT, type ContinueWatchingItem } from "@/mainview/lib/now-playing-idle";
import { useStoredState } from "@/mainview/lib/use-stored-state";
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

function IdleNowPlaying() {
	const playsQuery = trpc.history.recentPlays.useQuery();
	const listedQuery = trpc.anime.listed.useQuery();
	const settingsQuery = trpc.settings.get.useQuery();
	const playNext = trpc.library.playNext.useMutation();
	const animeInfo = useAnimeInfoNav();
	const { t } = useTranslation();
	const [activeShown, setActiveShown] = useSessionCount("nowPlaying.continueShown");
	const [olderShown, setOlderShown] = useSessionCount("nowPlaying.olderShown");
	function playContinue(item: ContinueWatchingItem): void {
		void playNext.mutateAsync({
			animeId: item.animeId,
			episodesWatched: item.nextEpisode - 1,
		});
	}
	function openItem(item: ContinueWatchingItem): void {
		animeInfo.open({ id: item.animeId, infoTab: "main" });
	}
	const listed = listedQuery.data ?? [];
	const skipStatus = new Set(listed.filter((row) => row.status === "Completed" || row.status === "Dropped").map((row) => row.id));
	const staleDays = settingsQuery.data?.continueWatchingStaleDays ?? 30;
	const continueWatching = buildContinueWatching(
		playsQuery.data?.plays ?? [],
		listed,
		Date.now(),
		staleDays * 24 * 60 * 60 * 1000,
		settingsQuery.data?.continueWatchingPlanned ?? false,
	);
	const activeContinue = [...continueWatching.recent, ...continueWatching.earlier];
	const continueItems = [...activeContinue, ...continueWatching.older];
	const airingSkip = new Set([...skipStatus, ...continueItems.map((item) => item.animeId)]);
	const airing = buildAiringSoon(listed, airingSkip, Date.now());
	const airingIds = airing.flatMap((group) => group.items.map((item) => item.animeId));
	const upcoming = buildUpcoming(listed, new Set([...skipStatus, ...airingIds]));
	const watchedLastWeek = playsQuery.data?.watchedLastWeek ?? 0;
	const playedAt = new Map<number, number>();
	for (const play of playsQuery.data?.plays ?? []) {
		const at = play.playedAt ? Date.parse(play.playedAt) : Number.NaN;
		if (!playedAt.has(play.animeId) && !Number.isNaN(at)) {
			playedAt.set(play.animeId, at);
		}
	}
	const [hero, ...upNext] = activeContinue;
	// nothing to continue: the hero shows the soonest airing episode on the list instead
	const nextAiring = airing[0]?.items[0] ? { day: airing[0].label, item: airing[0].items[0] } : null;
	const stats = [
		{ value: watchedLastWeek, label: t("nowPlaying.statWatchedLastWeek", { count: watchedLastWeek }) },
		{ value: listed.filter((row) => row.status === "Currently watching").length, label: t("nowPlaying.statWatching") },
		{ value: airingIds.length, label: t("nowPlaying.statAiring") },
		{ value: continueWatching.older.length, label: t("nowPlaying.statWaiting", { days: staleDays, count: staleDays }) },
	];

	if ((playsQuery.isPending && !playsQuery.data) || (listedQuery.isPending && !listedQuery.data)) {
		return <NowPlayingSkeleton />;
	}

	if (continueItems.length === 0 && airing.length === 0 && upcoming.length === 0) {
		return (
			<div className='flex h-full items-center justify-center p-4'>
				<ContinueWatchingEmpty className='min-h-64 w-full max-w-2xl' description={t("nowPlaying.waitingDescription")} />
			</div>
		);
	}

	return (
		<ScrollArea gutter={false} className='h-full' viewportClassName='px-6 pb-8'>
			<div className='flex w-full max-w-6xl flex-col gap-6'>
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
				{hero ? (
					<ContinueHero
						item={hero}
						bannerUrl={listed.find((row) => row.id === hero.animeId)?.bannerUrl}
						playedAt={playedAt.get(hero.animeId)}
						disabled={playNext.isPending}
						onPlay={() => playContinue(hero)}
						onEdit={() => animeInfo.open({ id: hero.animeId, infoTab: "list" })}
					/>
				) : nextAiring ? (
					<ContinueHero
						item={nextAiring.item}
						bannerUrl={listed.find((row) => row.id === nextAiring.item.animeId)?.bannerUrl}
						airing={`${nextAiring.day} · ${airingCaption(nextAiring.item)}`}
						onPlay={() => {}}
						onEdit={() => animeInfo.open({ id: nextAiring.item.animeId, infoTab: "list" })}
					/>
				) : null}
				<div className='grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]'>
					<div className='flex flex-col gap-6'>
						{upNext.length > 0 ? (
							<IdleSection title={t("nowPlaying.upNext")}>
								<ul className='flex flex-col'>
									{upNext.slice(0, activeShown).map((item) => (
										<ContinueRow
											key={item.animeId}
											item={item}
											variant='up-next'
											playedAt={playedAt.get(item.animeId)}
											disabled={playNext.isPending}
											onOpen={() => openItem(item)}
											onPlay={() => playContinue(item)}
										/>
									))}
								</ul>
								<LoadMore remaining={upNext.length - activeShown} onClick={() => setActiveShown((n) => n + CONTINUE_WATCHING_LIMIT)} />
							</IdleSection>
						) : null}
						{continueWatching.older.length > 0 ? (
							<IdleSection title={t("nowPlaying.olderThan", { days: staleDays, count: staleDays })}>
								<ul className='flex flex-col'>
									{continueWatching.older.slice(0, olderShown).map((item) => (
										<ContinueRow key={item.animeId} item={item} variant='older' disabled={playNext.isPending} onOpen={() => openItem(item)} onPlay={() => playContinue(item)} />
									))}
								</ul>
								<LoadMore remaining={continueWatching.older.length - olderShown} onClick={() => setOlderShown((n) => n + CONTINUE_WATCHING_LIMIT)} />
							</IdleSection>
						) : null}
					</div>
					<aside className='flex flex-col gap-6 lg:sticky lg:top-0'>
						{airing.length > 0 ? (
							<IdleSection title={t("nowPlaying.schedule")}>
								{airing.map((group) => (
									<div key={group.label} className='flex flex-col'>
										<h3 className='px-1 pb-1 text-xs text-muted-foreground'>{group.label}</h3>
										<ul className='flex flex-col'>
											{group.items.map((item) => (
												<IdleRow key={item.animeId} id={item.animeId} title={item.title} coverUrl={item.coverUrl} detail={airingCaption(item)} onClick={() => openItem(item)} />
											))}
										</ul>
									</div>
								))}
							</IdleSection>
						) : null}
						{upcoming.length > 0 ? (
							<IdleSection title={t("nowPlaying.upcoming")}>
								<ul className='flex flex-col'>
									{upcoming.map((item) => (
										<IdleRow
											key={item.id}
											id={item.id}
											title={item.title}
											coverUrl={item.coverUrl}
											detail={item.startsAt ? new Date(item.startsAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : (item.season ?? "")}
											onClick={() => {
												animeInfo.open({ id: item.id, infoTab: "main", title: item.title, coverUrl: item.coverUrl });
											}}
										/>
									))}
								</ul>
							</IdleSection>
						) : null}
					</aside>
				</div>
			</div>
		</ScrollArea>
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
function IdleSection({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className='flex flex-col gap-3'>
			<h2 className='sticky top-0 z-10 -mx-1 border-b bg-background/95 px-1 py-2 text-sm font-medium backdrop-blur-sm'>{title}</h2>
			{children}
		</section>
	);
}

function IdleRow({ id, title, coverUrl, detail, onClick }: { id: number; title: string; coverUrl?: string; detail: string; onClick: () => void }) {
	return (
		<li>
			<button type='button' onClick={onClick} className='flex w-full items-center gap-3 rounded-md px-1 py-1.5 text-left text-sm hover:bg-muted focus-visible:bg-muted'>
				<AnimeCover id={id} coverUrl={coverUrl} alt='' className='aspect-2/3 w-7 shrink-0 overflow-hidden rounded-sm bg-muted' lazy />
				<span className='min-w-0 flex-1 truncate'>{title}</span>
				<span className='shrink-0 text-xs text-muted-foreground tabular-nums'>{detail}</span>
			</button>
		</li>
	);
}

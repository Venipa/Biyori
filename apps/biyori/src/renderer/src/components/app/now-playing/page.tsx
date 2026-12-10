import { useTranslation } from "@biyori/translations/react";
import { type ReactNode, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { ContinueWatchingCard, ContinueWatchingEmpty } from "@/mainview/components/app/now-playing/continue-card";
import { IdleItemContextMenu } from "@/mainview/components/app/now-playing/item-menu";
import { MatchedPlayback } from "@/mainview/components/app/now-playing/matched";
import { NowPlayingSkeleton } from "@/mainview/components/app/now-playing/skeleton";
import { UnrecognizedPlayback } from "@/mainview/components/app/now-playing/unrecognized";
import { airingCaption, episodeLine } from "@/mainview/components/app/now-playing/utils";
import { Button } from "@/mainview/components/ui/button";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { buildAiringSoon, buildContinueWatching, buildUpcoming, CONTINUE_WATCHING_LIMIT, type ContinueWatchingItem } from "@/mainview/lib/now-playing-idle";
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
		<ScrollArea className='h-full'>
			{snapshot.unrecognized || !snapshot.match ? (
				<div className='flex w-full max-w-6xl flex-col gap-6 px-6 py-5 pb-10'>
					<UnrecognizedPlayback snapshot={snapshot} />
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
	const continueLabel = t("nowPlaying.continueWatching");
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
		<ScrollArea className='h-full' viewportClassName='px-6 pb-8'>
			<div className='flex w-full max-w-6xl flex-col gap-6'>
				<header className='flex flex-col gap-1 pt-5'>
					<h1 className='text-lg font-semibold tracking-tight'>{t("nowPlaying.idleTitle")}</h1>
					<p className='text-sm text-muted-foreground'>
						{t("nowPlaying.idleDescription")}
						{watchedLastWeek > 0 ? ` · ${t("nowPlaying.watchedLastWeek", { count: watchedLastWeek })}` : ""}
					</p>
				</header>
				<div className='grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]'>
					<div className='flex flex-col gap-6'>
						{activeContinue.length > 0 ? (
							<IdleSection title={continueLabel}>
								<ul aria-label={continueLabel} className='grid grid-cols-[repeat(auto-fill,11rem)] gap-3'>
									{activeContinue.slice(0, activeShown).map((item) => (
										<li key={item.animeId}>
											<ContinueWatchingCard item={item} disabled={playNext.isPending} playNextEnabled onActivate={() => playContinue(item)} />
										</li>
									))}
								</ul>
								<LoadMore remaining={activeContinue.length - activeShown} onClick={() => setActiveShown((n) => n + CONTINUE_WATCHING_LIMIT)} />
							</IdleSection>
						) : null}
						{continueWatching.older.length > 0 ? (
							<IdleSection title={t("nowPlaying.olderThan", { days: staleDays, count: staleDays })}>
								<ul className='flex flex-col'>
									{continueWatching.older.slice(0, olderShown).map((item) => (
										<IdleRow
											key={item.animeId}
											id={item.animeId}
											title={item.title}
											coverUrl={item.coverUrl}
											detail={episodeLine(item)}
											onClick={() => openItem(item)}
											menuItem={item}
										/>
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

/** Shown-count that survives view switches; sessionStorage clears on app restart. */
function useSessionCount(key: string): [number, (update: (count: number) => number) => void] {
	const [count, setCount] = useState(() => Number(sessionStorage.getItem(key)) || CONTINUE_WATCHING_LIMIT);
	return [
		count,
		(update) => {
			const next = update(count);
			sessionStorage.setItem(key, String(next));
			setCount(next);
		},
	];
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

function IdleRow({
	id,
	title,
	coverUrl,
	detail,
	onClick,
	menuItem,
}: {
	id: number;
	title: string;
	coverUrl?: string;
	detail: string;
	onClick: () => void;
	/** list entry rows get the same context menu as the continue cards (edit, status, play next) */
	menuItem?: ContinueWatchingItem;
}) {
	const row = (
		<button type='button' onClick={onClick} className='flex w-full items-center gap-3 rounded-md px-1 py-1.5 text-left text-sm hover:bg-muted focus-visible:bg-muted'>
			<AnimeCover id={id} coverUrl={coverUrl} alt='' className='aspect-2/3 w-7 shrink-0 overflow-hidden rounded-sm bg-muted' lazy />
			<span className='min-w-0 flex-1 truncate'>{title}</span>
			<span className='shrink-0 text-xs text-muted-foreground tabular-nums'>{detail}</span>
		</button>
	);
	return <li>{menuItem ? <IdleItemContextMenu item={menuItem} playNextEnabled render={row} /> : row}</li>;
}

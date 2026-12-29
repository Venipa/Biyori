import { useTranslation } from "@biyori/translations/react";
import { ExternalLinkIcon } from "lucide-react";
import { desktopRpc } from "@/desktop-rpc";
import { activeSection } from "@/lib/playback-sections";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { AnimeScoreControl } from "@/mainview/components/app/anime-info/score-control";
import { AnimeSeriesInfo } from "@/mainview/components/app/anime-info/series-info";
import { AnimeStatusNotice } from "@/mainview/components/app/anime-info/status-notice";
import { useWatchConfirm, WatchConfirmActions } from "@/mainview/components/app/confirm/watch-actions";
import { clock, PlaybackBar } from "@/mainview/components/app/now-playing/playback-bar";
import { formatNowPlayingLine, type NowPlayingSnapshot } from "@/mainview/components/app/now-playing/utils";
import { serviceAnimeUrl, serviceLabel, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Progress, ProgressLabel, ProgressValue } from "@/mainview/components/ui/progress";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { type EpisodeState, episodeGrid, episodeState, episodeWindow } from "@/mainview/lib/episode-grid";
import { formatTimeAgo } from "@/mainview/lib/format-date";
import { nextEpisodeIsAvailable } from "@/mainview/lib/list-progress";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export function MatchedPlayback({ snapshot }: { snapshot: NowPlayingSnapshot }) {
	const { t } = useTranslation();
	const service = useActiveService();
	const animeInfo = useAnimeInfoNav();
	const playNext = trpc.library.playNext.useMutation();
	const match = snapshot.match;
	const media = snapshot.media;
	const detailQuery = trpc.anime.byId.useQuery({ id: match?.id ?? 0 }, { enabled: Boolean(match?.id) });
	const libraryQuery = trpc.library.episodes.useQuery({ animeId: match?.id ?? 0 }, { enabled: Boolean(match?.id) });
	if (!match || !media) {
		return null;
	}
	const detail = detailQuery.data;

	const episode = snapshot.parsed?.episode;
	const group = snapshot.parsed?.group;
	const totalEpisodes = detail?.episodes ?? match.episodes;
	const total = totalEpisodes > 0 ? totalEpisodes : null;
	const watched = match.episodesWatched;
	const isMovie = detail?.type === "Movie";
	const currentEpisode = episode ?? watched;
	const nextEpisode = currentEpisode + 1;
	const lastAiredEpisode = detail?.lastAiredEpisode ?? match.lastAiredEpisode;
	const canWatchNext =
		!isMovie &&
		nextEpisodeIsAvailable({
			nextEpisode,
			totalEpisodes: total,
			lastAiredEpisode,
			libraryEpisodes: libraryQuery.data?.map((row) => row.episode),
		});
	const progressValue = total != null && total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : null;
	const nowPlayingLine = formatNowPlayingLine(episode, group, isMovie);
	const title = detail?.title ?? match.title;
	const status = match.status;
	const rewatching = match.rewatching;

	return (
		<div className='pb-10'>
			<div className='relative h-44 w-full overflow-hidden bg-muted'>
				{detail?.bannerUrl || match.bannerUrl ? (
					<AnimeCover id={match.id} kind='banner' sourceUrl={detail?.bannerUrl || match.bannerUrl} alt='' className='size-full object-cover' />
				) : detail?.coverUrl || match.coverUrl ? (
					// no banner: the poster, blurred and zoomed so its portrait crop reads as a backdrop
					<AnimeCover id={match.id} coverUrl={detail?.coverUrl || match.coverUrl || undefined} alt='' className='size-full scale-110 object-cover blur-xl saturate-150' />
				) : null}
				{/* one fade keeps the title readable on light and dark banners */}
				<div aria-hidden className='pointer-events-none absolute inset-0 bg-gradient-to-t from-background via-background/80 to-background/30' />
			</div>

			<div className='relative z-10 -mt-16 grid max-w-6xl grid-cols-[14rem_1fr] items-start gap-x-4 gap-y-3 px-6'>
				<div className='row-span-2 flex min-w-0 flex-col gap-2'>
					<div className='aspect-2/3 w-full overflow-hidden rounded-md border bg-muted shadow-md ring-1 ring-foreground/10'>
						<AnimeCover id={match.id} coverUrl={detail?.coverUrl || match.coverUrl || undefined} alt={t("nowPlaying.keyArt", { title })} className='size-full object-cover' />
					</div>
					{detail ? (
						<AnimeStatusNotice
							surface='nowPlaying'
							anime={{
								airingStatus: detail.airingStatus,
								lastAiredEpisode: detail.lastAiredEpisode,
								nextAiringAt: detail.nextAiringAt,
								endDate: detail.endDate,
								ratedRank: detail.ratedRank,
								popularRank: detail.popularRank,
							}}
						/>
					) : null}
				</div>

				<div className='flex min-h-16 min-w-0 flex-col justify-end gap-1 py-2'>
					<h1 className='text-balance text-lg font-semibold text-foreground sm:text-xl'>{title}</h1>
					<p className='text-sm text-muted-foreground'>
						{[nowPlayingLine, media.player, status ? listStatusLabel(status) : null, rewatching ? t("nowPlaying.rewatching") : null].filter(Boolean).join(" · ")}
					</p>
				</div>

				<div className='flex min-w-0 flex-col gap-4'>
					<PendingUpdateBar snapshot={snapshot} />

					{progressValue != null ? (
						<Progress value={progressValue} className='w-full max-w-48'>
							<ProgressLabel>{t("nowPlaying.progress")}</ProgressLabel>
							<ProgressValue>{() => (total != null ? t("nowPlaying.progressValue", { watched, total }) : t("nowPlaying.progressOpen", { watched }))}</ProgressValue>
						</Progress>
					) : (
						<p className='text-sm text-muted-foreground tabular-nums'>{t("nowPlaying.progressLine", { watched, total: total ?? t("common.unknown") })}</p>
					)}

					<div className='flex flex-wrap gap-2'>
						<Button
							type='button'
							variant='secondary'
							size='sm'
							onClick={() => {
								animeInfo.open({ id: match.id, infoTab: "list" });
							}}>
							{t("nowPlaying.editList")}
						</Button>
						{canWatchNext ? (
							<Button
								type='button'
								size='sm'
								disabled={playNext.isPending}
								onClick={() => {
									void playNext.mutateAsync({
										animeId: match.id,
										episodesWatched: currentEpisode,
									});
								}}>
								{t("nowPlaying.watchNext")}
							</Button>
						) : null}
						<AnimeScoreControl
							animeId={match.id}
							score={detail?.score ?? match.score}
							status={status ?? ""}
							progress={watched}
							notes={match.notes}
							rewatching={rewatching}
							timesRewatched={match.timesRewatched}
							dateStarted={match.dateStarted}
							dateCompleted={match.dateCompleted}
						/>
						<Button
							type='button'
							variant='ghost'
							size='sm'
							onClick={() => {
								void desktopRpc.request.openExternal({
									url: serviceAnimeUrl(service, match.id),
								});
							}}>
							{serviceLabel(service)}
							<ExternalLinkIcon data-icon='inline-end' />
						</Button>
					</div>

					{!isMovie ? (
						<EpisodeStrip
							playing={currentEpisode}
							watched={watched}
							total={totalEpisodes}
							airingStatus={detail?.airingStatus ?? match.airingStatus ?? null}
							lastAiredEpisode={lastAiredEpisode}
							nextAiringAt={detail?.nextAiringAt ?? null}
							libraryEpisodes={libraryQuery.data?.map((row) => row.episode) ?? []}
						/>
					) : null}

					{detailQuery.isLoading && !detail ? (
						<div className='flex flex-col gap-3'>
							<Skeleton className='h-4 w-32' />
							<Skeleton className='h-24 w-full' />
							<Skeleton className='h-4 w-24' />
							<Skeleton className='h-20 w-full' />
						</div>
					) : (
						<AnimeSeriesInfo
							anime={{
								title: detail?.title ?? match.title,
								titles: detail?.titles ?? match.titles,
								type: detail?.type ?? match.type ?? "",
								episodes: detail?.episodes ?? match.episodes,
								airingStatus: detail?.airingStatus ?? match.airingStatus ?? "",
								season: detail?.season ?? match.season ?? "",
								genres: detail?.genres ?? match.genres ?? [],
								tags: detail?.tags ?? [],
								producers: detail?.producers ?? match.producers ?? [],
								averageScore: detail?.averageScore ?? match.averageScore ?? 0,
								synopsis: detail?.synopsis ?? match.synopsis ?? "",
								yourScore: detail?.score ?? match.score,
							}}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

/** The list write that is coming (counting down, waiting for a yes or for the player to close), and the opening and ending of the playing file. */
function PendingUpdateBar({ snapshot }: { snapshot: NowPlayingSnapshot }) {
	const { t } = useTranslation();
	const { pending, confirm, skip } = useWatchConfirm();
	const counting = snapshot.delayRemainingSeconds > 0 ? snapshot.parsed?.episode : undefined;
	const skipSection = trpc.media.skipSection.useMutation();
	const sections = snapshot.playback?.sections ?? [];
	const held = snapshot.waitingForExit ? snapshot.parsed?.episode : undefined;
	const updates = pending != null || held != null || counting != null;
	if (!updates && sections.length === 0) {
		return null;
	}
	const playback = snapshot.playback?.targetPercent != null || sections.length > 0 ? snapshot.playback : null;
	const section = playback && activeSection(sections, playback.position);
	const playedShare = playback ? Math.min(100, (playback.position / playback.duration) * 100) : 0;
	return (
		<div className='flex max-w-xl flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm'>
			<span className='min-w-0 flex-1'>
				{pending
					? t("nowPlaying.updateAsk", { episode: pending.episode })
					: held != null
						? t("nowPlaying.updateOnExit", { episode: held })
						: counting == null
							? t("nowPlaying.kicker")
							: playback?.targetPercent != null
								? t("nowPlaying.updateAtPercent", { episode: counting, percent: playback.targetPercent })
								: t("nowPlaying.updateCountdown", { episode: counting, seconds: snapshot.delayRemainingSeconds })}
			</span>
			{section ? (
				<Button type='button' size='sm' disabled={skipSection.isPending} onClick={() => skipSection.mutate()}>
					{t(section.kind === "opening" ? "nowPlaying.skipOpening" : "nowPlaying.skipEnding")}
				</Button>
			) : null}
			{pending ? (
				<WatchConfirmActions disabled={confirm.isPending} onSkip={() => skip.mutate()} onUpdate={() => confirm.mutate()} />
			) : updates ? (
				<Button type='button' variant='outline' size='sm' disabled={skip.isPending} onClick={() => skip.mutate()}>
					{t("confirm.skip")}
				</Button>
			) : null}
			{playback && (!pending || sections.length > 0) ? (
				<div className='flex w-full flex-col gap-1'>
					<PlaybackBar className='h-1' position={playback.position} duration={playback.duration} mark={playback.targetPercent} sections={sections} />
					<span className='text-xs text-muted-foreground tabular-nums'>
						{t("nowPlaying.playbackPosition", { position: clock(playback.position), duration: clock(playback.duration), percent: Math.floor(playedShare) })}
						{section ? ` · ${t(section.kind === "opening" ? "nowPlaying.openingUntil" : "nowPlaying.endingUntil", { time: clock(section.end) })}` : null}
					</span>
				</div>
			) : null}
		</div>
	);
}

const STRIP_STATE: Record<
	EpisodeState,
	{ className: string; key: "anime.episodeStatusWatched" | "anime.episodeStatusLibrary" | "anime.episodeStatusMissing" | "anime.episodeStatusUpcoming" }
> = {
	watched: { className: "text-muted-foreground", key: "anime.episodeStatusWatched" },
	library: { className: "text-emerald-300", key: "anime.episodeStatusLibrary" },
	aired: { className: "text-amber-300", key: "anime.episodeStatusMissing" },
	upcoming: { className: "border-dashed text-muted-foreground", key: "anime.episodeStatusUpcoming" },
};

/** Five episodes around the playing one, coloured like the title page's episode blocks. */
function EpisodeStrip({
	playing,
	watched,
	total,
	airingStatus,
	lastAiredEpisode,
	nextAiringAt,
	libraryEpisodes,
}: {
	playing: number;
	watched: number;
	total: number;
	airingStatus: string | null;
	lastAiredEpisode: number | null;
	nextAiringAt: string | null;
	libraryEpisodes: number[];
}) {
	const { t } = useTranslation();
	const local = new Set(libraryEpisodes);
	const grid = episodeGrid({ episodes: total, airingStatus, lastAiredEpisode, progress: watched, localMax: Math.max(0, ...libraryEpisodes) });
	const episodes = episodeWindow(Math.max(playing, 1), total);
	return (
		<section aria-label={t("nowPlaying.episodes")} className='flex max-w-2xl gap-1.5'>
			{episodes.map((episode) => {
				const state = episodeState(episode, watched, local, grid.aired);
				const current = episode === playing;
				const airs = state === "upcoming" && episode === grid.aired + 1 && nextAiringAt ? t("anime.airsAt", { when: formatTimeAgo(nextAiringAt) }) : null;
				return (
					<div
						key={episode}
						aria-current={current ? "true" : undefined}
						className={cn("min-w-0 flex-1 rounded-md border px-2 py-1.5 text-xs", current ? "border-emerald-400/70 bg-emerald-400/10" : STRIP_STATE[state].className)}>
						<div className='font-medium text-foreground tabular-nums'>{t("nowPlaying.episodeNumber", { episode })}</div>
						<div className='truncate'>{current ? t("nowPlaying.playing") : (airs ?? t(STRIP_STATE[state].key))}</div>
					</div>
				);
			})}
		</section>
	);
}

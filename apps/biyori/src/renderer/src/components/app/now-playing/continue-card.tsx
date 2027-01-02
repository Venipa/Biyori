import { t, useTranslation } from "@biyori/translations/react";
import { PencilIcon, PlayCircleIcon, PlayIcon } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { IdleItemContextMenu, IdleItemDropdown } from "@/mainview/components/app/now-playing/item-menu";
import { episodeLine, lastPlayedArt } from "@/mainview/components/app/now-playing/utils";
import { Button } from "@/mainview/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia } from "@/mainview/components/ui/empty";
import { titleWhenCut } from "@/mainview/lib/cut-title";
import { type ContinueWatchingItem, formatCountdown } from "@/mainview/lib/now-playing-idle";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export function ContinueWatchingEmpty({ className, description, children }: { className?: string; description?: string; children?: ReactNode }) {
	const { t } = useTranslation();
	const art = trpc.history.latest.useQuery(undefined, { select: lastPlayedArt }).data ?? null;
	return (
		<Empty className={cn("relative justify-center overflow-hidden border p-3", className)}>
			{art != null ? (
				<AnimeCover
					id={art.id}
					kind={art.kind}
					sourceUrl={art.kind === "banner" ? art.url : undefined}
					coverUrl={art.url}
					alt=''
					className='pointer-events-none absolute inset-0 size-full opacity-10 grayscale scale-110 object-center object-cover'
				/>
			) : null}
			<EmptyHeader className='relative z-10 max-w-none gap-2'>
				<EmptyMedia variant='icon'>
					<PlayCircleIcon />
				</EmptyMedia>
				<EmptyDescription className='text-xs/snug'>{t("nowPlaying.waitingTitle")}</EmptyDescription>
				{description != null ? <EmptyDescription>{description}</EmptyDescription> : null}
			</EmptyHeader>
			{children ? <EmptyContent className='relative z-10 flex-row justify-center'>{children}</EmptyContent> : null}
		</Empty>
	);
}

const relativeDays = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** "3 days ago" from the last play, or nothing when there is no play time. */
export function playedAgo(playedAt: number | undefined, now = Date.now()): string | null {
	if (playedAt == null) {
		return null;
	}
	return relativeDays.format(-Math.max(0, Math.floor((now - playedAt) / 86_400_000)), "day");
}

function nextCaption(item: ContinueWatchingItem): string {
	const total = item.episodes != null && item.episodes > 0 ? item.episodes : null;
	return total != null ? t("nowPlaying.nextEpisodeOf", { episode: item.nextEpisode, total }) : t("nowPlaying.nextEpisode", { episode: item.nextEpisode });
}

/** The latest show to continue: banner art, big play button, edit and the item menu. */
export function ContinueHero({
	item,
	bannerUrl,
	playedAt,
	disabled,
	airing,
	className,
	onPlay,
	onEdit,
}: {
	item: ContinueWatchingItem;
	bannerUrl?: string | null;
	playedAt?: number;
	disabled?: boolean;
	/** when set, the item is the next airing episode (nothing to play yet): this is its air time line */
	airing?: string;
	className?: string;
	onPlay: () => void;
	onEdit: () => void;
}) {
	const { t } = useTranslation();
	const meta = [item.type, airing ?? nextCaption(item), airing ? null : playedAgo(playedAt)].filter(Boolean).join(" · ");
	const canPlay = !disabled && airing == null;
	return (
		<IdleItemContextMenu
			item={item}
			playNextEnabled={canPlay}
			render={
				<section
					aria-label={airing ? t("nowPlaying.nextAiring") : t("nowPlaying.continueWatching")}
					className={cn("relative isolate flex overflow-hidden rounded-xl border bg-muted", className)}>
					<AnimeCover
						id={item.animeId}
						kind={bannerUrl ? "banner" : "cover"}
						sourceUrl={bannerUrl ?? undefined}
						coverUrl={item.coverUrl}
						alt=''
						// a stretched poster looks pixelated, so without a banner it is only a colour wash
						className={cn("absolute -z-10 [&_img]:object-cover", bannerUrl ? "inset-0 size-full" : "-inset-10 blur-2xl")}
						instant
					/>
					<span aria-hidden className='absolute inset-0 -z-10 bg-linear-to-r from-black/85 via-black/55 to-black/10' />
					<div className='flex w-full items-end gap-5 p-6'>
						<AnimeCover id={item.animeId} coverUrl={item.coverUrl} alt='' className='aspect-2/3 w-24 shrink-0 overflow-hidden rounded-md bg-muted shadow-lg' instant />
						<div className='flex min-w-0 flex-col gap-1 text-white'>
							<span className='text-xs font-medium text-white/75'>{airing ? t("nowPlaying.nextAiring") : t("nowPlaying.continueWatching")}</span>
							<h2 className='line-clamp-2 text-2xl font-semibold leading-tight' onMouseEnter={titleWhenCut}>
								{item.title}
							</h2>
							<p className='text-sm text-white/75'>{meta}</p>
							<div className='mt-3 flex gap-2'>
								{airing ? (
									<AiringCountdownButton episode={item.nextEpisode} airingAt={item.nextAiringAt} />
								) : (
									<Button size='lg' disabled={disabled} onClick={onPlay}>
										<PlayIcon className='fill-current' />
										{t("nowPlaying.playEpisode", { episode: item.nextEpisode })}
									</Button>
								)}
								<Button size='lg' variant='secondary' onClick={onEdit}>
									<PencilIcon />
									{t("nowPlaying.edit")}
								</Button>
								<IdleItemDropdown item={item} playNextEnabled={canPlay} className='size-9' />
							</div>
						</div>
					</div>
				</section>
			}
		/>
	);
}

/** Disabled play button for an episode that has not aired yet, counting down to its air time. */
function AiringCountdownButton({ episode, airingAt }: { episode: number; airingAt?: string }) {
	const { t } = useTranslation();
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	const left = airingAt ? formatCountdown(Date.parse(airingAt) - now) : null;
	return (
		<Button size='lg' disabled className='border-white/15 bg-black/45 text-white/80 backdrop-blur-md disabled:opacity-100'>
			<PlayIcon className='fill-current' />
			{t("nowPlaying.playEpisode", { episode })}
			<span aria-hidden>·</span>
			<span className='tabular-nums'>{left ? t("nowPlaying.airsIn", { time: left }) : t("nowPlaying.airingNow")}</span>
		</Button>
	);
}

/**
 * One show to continue. `up-next`: two lines and a labelled play button; `up-next-narrow`: the same with an icon, for the column beside the hero;
 * `older`: one line and an icon play button. Row click opens the info, right-click the menu.
 */
export function ContinueRow({
	item,
	variant,
	playedAt,
	disabled,
	onOpen,
	onPlay,
}: {
	item: ContinueWatchingItem;
	variant: "up-next" | "up-next-narrow" | "older";
	playedAt?: number;
	disabled?: boolean;
	onOpen: () => void;
	onPlay: () => void;
}) {
	const { t } = useTranslation();
	const upNext = variant !== "older";
	const playName = t("nowPlaying.playTitleEpisode", { title: item.title, episode: item.nextEpisode });
	return (
		<li className='group flex items-center gap-2 rounded-md pr-1 hover:bg-muted has-focus-visible:bg-muted'>
			<IdleItemContextMenu
				item={item}
				playNextEnabled={!disabled}
				render={
					<button
						type='button'
						onClick={onOpen}
						className={cn("flex min-w-0 flex-1 items-center gap-3 px-1 text-left text-sm outline-none", variant === "up-next" ? "py-2" : "py-1.5")}>
						<AnimeCover
							id={item.animeId}
							coverUrl={item.coverUrl}
							alt=''
							className={cn("aspect-2/3 shrink-0 overflow-hidden rounded-sm bg-muted", variant === "up-next" ? "w-10" : upNext ? "w-9" : "w-7")}
							instant
						/>
						{upNext ? (
							<span className='flex min-w-0 flex-1 flex-col'>
								<span className='truncate font-medium' onMouseEnter={titleWhenCut}>
									{item.title}
								</span>
								<span className='truncate text-xs text-muted-foreground'>{[nextCaption(item), playedAgo(playedAt)].filter(Boolean).join(" · ")}</span>
							</span>
						) : (
							<>
								<span className='min-w-0 flex-1 truncate text-foreground/85' onMouseEnter={titleWhenCut}>
									{item.title}
								</span>
								<span className='shrink-0 text-xs text-muted-foreground tabular-nums'>{episodeLine(item)}</span>
							</>
						)}
					</button>
				}
			/>
			{variant === "up-next" ? (
				<Button variant='outline' size='sm' disabled={disabled} aria-label={playName} onClick={onPlay}>
					<PlayIcon className='fill-current' />
					{t("nowPlaying.playEpisode", { episode: item.nextEpisode })}
				</Button>
			) : (
				<Button
					variant='ghost'
					size='icon-sm'
					disabled={disabled}
					aria-label={playName}
					title={t("nowPlaying.playEpisode", { episode: item.nextEpisode })}
					className='opacity-60 group-hover:opacity-100 focus-visible:opacity-100'
					onClick={onPlay}>
					<PlayIcon className='fill-current' />
				</Button>
			)}
		</li>
	);
}

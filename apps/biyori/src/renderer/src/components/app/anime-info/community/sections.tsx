import { useTranslation } from "@biyori/translations/react";
import { EyeIcon, HeartIcon, type LucideIcon, MessageSquareIcon, StarIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { formatScore } from "@/lib/anilist-score";
import { withVote } from "@/lib/recommendation-votes";
import type { CommunityOverview, CommunityPage, CommunityRecommendation, CommunitySocial, CommunityUser, RecommendationRating } from "@/lib/schemas/community";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { PostError } from "@/mainview/components/app/anime-info/community/comments";
import type { ReaderTarget } from "@/mainview/components/app/anime-info/community/reader";
import { TitleCardMenu } from "@/mainview/components/app/anime-info/title-card-menu";
import { ChevronScroller } from "@/mainview/components/app/shared/chevron-scroller";
import { htmlExcerpt } from "@/mainview/components/app/shared/community-html";
import { ScoreHistogram, StatusBar } from "@/mainview/components/app/shared/stat-charts";
import { Button } from "@/mainview/components/ui/button";
import { Image } from "@/mainview/components/ui/image";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { useAnilistScoreFormat } from "@/mainview/lib/anilist-score-format";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import type { AnimeInfoFrame } from "@/mainview/lib/anime-info-stack";
import { formatTimeAgo } from "@/mainview/lib/format-date";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { ListStatus } from "@/shared/list";

// same dots as the sidebar's list rows
export const STATUS_DOT = {
	"Currently watching": { dot: "bg-list-playing-foreground", labelKey: "nav.watching" },
	Completed: { dot: "bg-list-completed-foreground", labelKey: "nav.completed" },
	"On hold": { dot: "bg-list-hold-foreground", labelKey: "nav.onHold" },
	Dropped: { dot: "bg-list-dropped-foreground", labelKey: "nav.dropped" },
	"Plan to watch": { dot: "bg-list-planned-foreground", labelKey: "nav.planToWatch" },
} as const satisfies Record<ListStatus, { dot: string; labelKey: string }>;

const compact = new Intl.NumberFormat(undefined, { notation: "compact" });
const signed = new Intl.NumberFormat(undefined, { notation: "compact", signDisplay: "exceptZero" });
// no keepPreviousData: another title's data must never show here
export const OVERVIEW_FETCH = { staleTime: 5 * 60_000, retry: false } as const;
const QUERY = { ...OVERVIEW_FETCH, refetchOnWindowFocus: false, placeholderData: undefined } as const;
export const moreOptions = (enabled: boolean) => ({
	...QUERY,
	enabled,
	initialCursor: 2,
	getNextPageParam: (last: CommunityPage<unknown>) => (last.hasNextPage ? last.page + 1 : undefined),
});

/** The saved copy shows at once. The requests go out after a short stay on the title, so arrowing through titles sends nothing. */
export function useCommunityOverview(mediaId: number, wanted: { overview: boolean; social: boolean }) {
	const [stayedOn, setStayedOn] = useState<number | null>(null);
	useEffect(() => {
		const stay = window.setTimeout(() => setStayedOn(mediaId), 400);
		return () => window.clearTimeout(stay);
	}, [mediaId]);
	const stayed = stayedOn === mediaId;
	const saved = trpc.community.saved.useQuery({ mediaId }, { ...QUERY, enabled: wanted.overview || wanted.social }).data;
	const overview = trpc.community.overview.useQuery({ mediaId }, { ...QUERY, enabled: wanted.overview && stayed });
	const social = trpc.community.social.useQuery({ mediaId }, { ...QUERY, enabled: wanted.social && stayed });
	return {
		overview: overview.data ?? saved?.overview ?? undefined,
		social: social.data ?? saved?.social ?? undefined,
		/** false while only the saved copy shows: its votes may be outdated */
		socialLoaded: social.data !== undefined,
		overviewError: overview.error,
		socialError: social.error,
		retry: () => {
			for (const query of [overview, social]) {
				if (query.isError) {
					void query.refetch();
				}
			}
		},
	};
}

function Avatar({ user }: { user: CommunityUser }) {
	return <Image src={user.avatarUrl} alt='' loading='lazy' className='size-7 shrink-0 rounded-md' />;
}

export const SCORE_STAR = "fill-amber-300 text-amber-300";

/** An icon and a short number; screen readers get the whole sentence. `relative` keeps the hidden text inside sideways scrollers. */
function Count({ icon: Icon, value, label }: { icon: LucideIcon; value: string; label: string }) {
	return (
		<span className='relative flex shrink-0 items-center gap-1 tabular-nums' title={label}>
			<Icon className={cn("size-3", Icon === StarIcon && SCORE_STAR)} aria-hidden />
			<span aria-hidden>{value}</span>
			<span className='sr-only'>{label}</span>
		</span>
	);
}

export function StatsSection({ data }: { data: CommunityOverview | undefined }) {
	const { t } = useTranslation();
	const scored = data?.scores.reduce((sum, bucket) => sum + bucket.count, 0) ?? 0;
	const listed = data?.statuses.reduce((sum, item) => sum + item.count, 0) ?? 0;
	const largest = Math.max(1, ...(data?.scores.map((bucket) => bucket.count) ?? []));
	const heading = (title: string, count: number) => (
		<div className='flex items-baseline gap-2'>
			<h3 className='text-sm font-semibold'>{title}</h3>
			{data ? <span className='text-xs text-muted-foreground tabular-nums'>{t("community.people", { count, shown: count.toLocaleString() })}</span> : null}
		</div>
	);
	return (
		<div className='grid grid-cols-2 gap-8 @max-[44rem]/title:grid-cols-1'>
			<div className='flex min-w-0 flex-col gap-2'>
				{heading(t("community.scores"), scored)}
				<div className='flex h-44 flex-col'>
					{!data ? (
						<Skeleton className='size-full' />
					) : scored > 0 ? (
						<ScoreHistogram buckets={data.scores.map((bucket) => ({ ...bucket, ratio: bucket.count / largest }))} mean={0} />
					) : (
						<p className='text-sm text-muted-foreground'>{t("community.noStats")}</p>
					)}
				</div>
			</div>
			<div className='flex min-w-0 flex-col gap-2'>
				{heading(t("community.lists"), listed)}
				{data ? <StatusBar items={data.statuses.map((item) => ({ label: item.status, count: item.count }))} /> : <Skeleton className='h-14 w-full' />}
			</div>
		</div>
	);
}

/** The first page plus the ones loaded on request; lists shift between requests, so ids repeat. */
export function withMore<T extends { id: number }>(first: CommunityPage<T>, pages: CommunityPage<T>[] = []): T[] {
	return [...new Map([first, ...pages].flatMap((page) => page.items).map((item) => [item.id, item])).values()];
}

export function MoreButton({
	first,
	more,
	wanted,
	onWant,
	label,
}: {
	first: CommunityPage<unknown>;
	more: { data?: unknown; hasNextPage: boolean; isFetching: boolean; error: { message: string } | null; fetchNextPage: () => unknown; refetch: () => unknown };
	wanted: boolean;
	onWant: () => void;
	label: string;
}) {
	if (!(more.data ? more.hasNextPage : first.hasNextPage)) {
		return null;
	}
	return (
		<div className='mt-3 flex flex-wrap items-center gap-3'>
			<Button
				type='button'
				variant='outline'
				size='sm'
				loading={more.isFetching}
				onClick={() => {
					if (!wanted && !more.data) {
						onWant();
						return;
					}
					void (more.data ? more.fetchNextPage() : more.refetch());
				}}>
				{label}
			</Button>
			{more.error ? (
				<p role='alert' className='text-sm text-destructive'>
					{more.error.message}
				</p>
			) : null}
		</div>
	);
}

const FOLLOWING_GRID = "grid grid-cols-3 gap-x-4 gap-y-3 @max-[44rem]/title:grid-cols-2 @max-[28rem]/title:grid-cols-1";

export function FollowingSection({ mediaId, first, episodes }: { mediaId: number; first: CommunitySocial["following"] | undefined; episodes: number }) {
	const { t } = useTranslation();
	const scoreFormat = useAnilistScoreFormat();
	const [wanted, setWanted] = useState(false);
	const more = trpc.community.following.useInfiniteQuery({ mediaId }, moreOptions(wanted));
	if (!first) {
		return (
			<div className={FOLLOWING_GRID}>
				{[0, 1, 2].map((key) => (
					<Skeleton key={key} className='h-9' />
				))}
			</div>
		);
	}
	return (
		<>
			<ul className={FOLLOWING_GRID}>
				{withMore(first, more.data?.pages).map((entry) => {
					const status = STATUS_DOT[entry.status as ListStatus];
					return (
						<li key={entry.id} className='flex h-9 min-w-0 items-center gap-2'>
							<Avatar user={entry.user} />
							<div className='flex min-w-0 flex-1 flex-col'>
								<span className='truncate text-sm font-medium'>{entry.user.name}</span>
								<span className='flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums'>
									<span className={cn("size-1.5 shrink-0 rounded-full", status?.dot)} aria-hidden />
									<span className='truncate'>
										{entry.rewatching ? t("anime.rewatching") : status ? t(status.labelKey) : entry.status}
										{entry.progress > 0 ? ` · ${t("community.progress", { progress: entry.progress, total: episodes > 0 ? episodes : t("seasons.unknownMark") })}` : null}
									</span>
								</span>
							</div>
							{entry.score > 0 ? (
								<Count icon={StarIcon} value={formatScore(entry.score, scoreFormat)} label={`${t("anime.score")} ${formatScore(entry.score, scoreFormat)}`} />
							) : null}
						</li>
					);
				})}
			</ul>
			<MoreButton first={first} more={more} wanted={wanted} onWant={() => setWanted(true)} label={t("community.moreFollowing")} />
		</>
	);
}

const REVIEW_GRID = "grid grid-cols-2 gap-3 @max-[44rem]/title:grid-cols-1";

export function ReviewsSection({ mediaId, first, onOpen }: { mediaId: number; first: CommunitySocial["reviews"] | undefined; onOpen: (target: ReaderTarget) => void }) {
	const { t } = useTranslation();
	const [wanted, setWanted] = useState(false);
	const more = trpc.community.reviews.useInfiniteQuery({ mediaId }, moreOptions(wanted));
	if (!first) {
		return (
			<div className={REVIEW_GRID}>
				{[0, 1, 2, 3].map((key) => (
					<Skeleton key={key} className='h-40' />
				))}
			</div>
		);
	}
	if (first.items.length === 0) {
		return <p className='text-sm text-muted-foreground'>{t("community.noReviews")}</p>;
	}
	return (
		<>
			<ul className={REVIEW_GRID}>
				{withMore(first, more.data?.pages).map((review) => (
					<li key={review.id} className='min-w-0'>
						<button
							type='button'
							className='flex h-40 w-full flex-col gap-1.5 rounded-md border bg-card p-3 text-left ring-1 ring-transparent outline-none transition-shadow duration-150 hover:ring-foreground/15 focus-visible:ring-ring'
							onClick={() => onOpen({ kind: "review", review, mediaId })}>
							<span className='line-clamp-2 shrink-0 text-sm font-medium'>{review.summary}</span>
							<span className='min-h-0 flex-1'>
								<span className='line-clamp-3 text-xs text-muted-foreground'>{htmlExcerpt(review.html, 190)}</span>
							</span>
							<span className='flex w-full items-center gap-3 text-xs text-muted-foreground'>
								<span className='flex min-w-0 flex-1 items-center gap-2'>
									<Avatar user={review.user} />
									<span className='truncate'>{review.user.name}</span>
								</span>
								{review.score > 0 ? <Count icon={StarIcon} value={String(review.score)} label={`${t("anime.score")} ${review.score}`} /> : null}
								<Count
									icon={ThumbsUpIcon}
									value={`${review.rating}/${review.ratingAmount}`}
									label={t("community.likedBy", { rating: review.rating, total: review.ratingAmount })}
								/>
							</span>
						</button>
					</li>
				))}
			</ul>
			<MoreButton first={first} more={more} wanted={wanted} onWant={() => setWanted(true)} label={t("community.moreReviews")} />
		</>
	);
}

export function ThreadsSection({ mediaId, first, onOpen }: { mediaId: number; first: CommunitySocial["threads"] | undefined; onOpen: (target: ReaderTarget) => void }) {
	const { t } = useTranslation();
	const [wanted, setWanted] = useState(false);
	const more = trpc.community.threads.useInfiniteQuery({ mediaId }, moreOptions(wanted));
	if (!first) {
		return (
			<div className='flex flex-col gap-0.5'>
				{[0, 1, 2, 3, 4].map((key) => (
					<Skeleton key={key} className='h-11' />
				))}
			</div>
		);
	}
	if (first.items.length === 0) {
		return <p className='text-sm text-muted-foreground'>{t("community.noThreads")}</p>;
	}
	const ago = (seconds: number) => formatTimeAgo(new Date(seconds * 1000).toISOString());
	return (
		<>
			<ul className='flex flex-col gap-0.5'>
				{withMore(first, more.data?.pages).map((thread) => (
					<li key={thread.id}>
						<button
							type='button'
							className='-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-md px-2 py-1 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:bg-muted/60'
							onClick={() => onOpen({ kind: "thread", thread, mediaId })}>
							<Avatar user={thread.user} />
							<span className='flex min-w-0 flex-1 flex-col'>
								<span className='truncate text-sm font-medium'>{thread.title}</span>
								<span className='truncate text-xs text-muted-foreground'>
									{thread.repliedAt && thread.replyUserName
										? t("community.lastReply", { name: thread.user.name, when: ago(thread.repliedAt), replyName: thread.replyUserName })
										: t("community.startedBy", { name: thread.user.name, when: ago(thread.createdAt) })}
								</span>
							</span>
							<span className='flex shrink-0 gap-3 text-xs text-muted-foreground'>
								<Count icon={HeartIcon} value={compact.format(thread.likeCount)} label={t("community.likes", { count: thread.likeCount })} />
								<Count icon={MessageSquareIcon} value={compact.format(thread.replyCount)} label={t("community.comments", { count: thread.replyCount })} />
								<Count icon={EyeIcon} value={compact.format(thread.viewCount)} label={t("community.views", { count: thread.viewCount })} />
							</span>
						</button>
					</li>
				))}
			</ul>
			<MoreButton first={first} more={more} wanted={wanted} onWant={() => setWanted(true)} label={t("community.moreThreads")} />
		</>
	);
}

/** Your like or dislike of a recommendation, on its poster; clicking the active one takes it back. It shows at once, also when AniList gets it later. */
function RecommendationVote({
	mediaId,
	item,
	disabled,
	onError,
}: {
	mediaId: number;
	item: CommunityRecommendation;
	disabled: boolean;
	onError: (error: { message: string } | null) => void;
}) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const patch = (id: number, change: (entry: CommunityRecommendation) => CommunityRecommendation) =>
		utils.community.social.setData({ mediaId }, (data) => data && { ...data, recommendations: data.recommendations.map((entry) => (entry.id === id ? change(entry) : entry)) });
	const rate = trpc.community.rateRecommendation.useMutation({
		retry: false,
		// offline too: main stores the vote and sends it later; the default would hold it here, and closing the app would lose it
		networkMode: "always",
		onMutate: ({ id, rating }) => {
			onError(null);
			patch(id, (entry) => withVote(entry, rating));
			return { before: item.userRating };
		},
		onError: (error, { id, rating }, context) => {
			onError(error);
			// a newer click stands
			patch(id, (entry) => (entry.userRating === rating && context ? withVote(entry, context.before) : entry));
		},
		// null: not sent yet, or replaced by a newer click
		onSuccess: (result, { id, rating }) => {
			if (result) {
				patch(id, (entry) => (entry.userRating === rating ? { ...entry, ...result } : entry));
			}
		},
	});
	const button = (rating: RecommendationRating, Icon: LucideIcon, label: string, activeColor: string) => {
		const active = item.userRating === rating;
		return (
			<button
				type='button'
				className='flex size-6 items-center justify-center rounded-sm outline-none transition-[background-color,scale] hover:bg-white/20 hover:text-white focus-visible:ring-2 focus-visible:ring-ring active:scale-90 disabled:pointer-events-none motion-reduce:transition-none'
				title={label}
				aria-label={label}
				aria-pressed={active}
				disabled={disabled}
				onClick={() => rate.mutate({ mediaId, id: item.id, rating: active ? "NO_RATING" : rating })}>
				<Icon className={cn("size-3.5 fill-current transition-colors duration-200", active && activeColor)} aria-hidden />
			</button>
		);
	};
	const votes = t("community.votes", { count: item.votes });
	return (
		<div className='pointer-events-auto flex w-full items-center rounded-md bg-black/65 px-0.5 text-xs text-white/85 tabular-nums backdrop-blur-sm'>
			{button("RATE_UP", ThumbsUpIcon, t("community.likeRecommendation"), "text-emerald-400")}
			{button("RATE_DOWN", ThumbsDownIcon, t("community.dislikeRecommendation"), "text-red-400")}
			<span className='relative ml-auto pr-1 font-medium' title={votes}>
				<span aria-hidden>{signed.format(item.votes)}</span>
				<span className='sr-only'>{votes}</span>
			</span>
		</div>
	);
}

/** Ids of the completed titles, or none while the setting is off. */
function useDimmedTitles(): ReadonlySet<number> {
	const enabled = trpc.settings.get.useQuery(undefined, { select: (settings) => settings.dimWatchedRecommendations }).data ?? false;
	const listed = trpc.anime.listed.useQuery(undefined, { enabled }).data;
	return useMemo(() => new Set(enabled ? listed?.filter((row) => row.status === "Completed").map((row) => row.id) : []), [enabled, listed]);
}

export function RecommendedSection({
	mediaId,
	items,
	canVote,
	from,
}: {
	mediaId: number;
	items: CommunityRecommendation[] | undefined;
	canVote: boolean;
	from: Pick<AnimeInfoFrame, "title" | "coverUrl" | "season">;
}) {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	const dimmedTitles = useDimmedTitles();
	const [voteError, setVoteError] = useState<{ message: string } | null>(null);
	const row = (children: ReactNode) => <ol className='flex w-max gap-3'>{children}</ol>;
	const open = (item: CommunityRecommendation) =>
		animeInfo.push({ id: item.id, infoTab: "main", title: item.title, coverUrl: item.coverUrl || undefined, mediaType: item.mediaType === "MANGA" ? "MANGA" : undefined }, from);
	if (!items) {
		return (
			<div className='overflow-hidden'>
				{row(
					[0, 1, 2, 3, 4, 5].map((key) => (
						<li key={key} className='flex w-28 shrink-0 flex-col gap-1'>
							<Skeleton className='aspect-2/3 w-full' />
							<Skeleton className='h-4' />
							<Skeleton className='h-4 w-2/3' />
						</li>
					)),
				)}
			</div>
		);
	}
	return (
		<>
			<ChevronScroller className='w-full' arrowTop='top-[38%]'>
				{row(
					items.map((item) => {
						const dimmed = item.mediaType !== "MANGA" && dimmedTitles.has(item.id);
						return (
							<li key={item.id} className='w-28 shrink-0'>
								<TitleCardMenu media={item} onOpen={() => open(item)}>
									<div className='group relative'>
										<button
											type='button'
											className='relative flex w-full flex-col gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
											title={item.title}
											onClick={() => open(item)}>
											<AnimeCover
												id={item.id}
												coverUrl={item.coverUrl || undefined}
												alt=''
												className={cn(
													"aspect-2/3 w-full overflow-hidden rounded-md bg-muted transition-[filter]",
													dimmed ? "brightness-40 group-hover:brightness-100 group-has-focus-visible:brightness-100" : "group-hover:brightness-110",
												)}
												lazy
											/>
											<span className='w-full truncate text-xs font-medium'>{item.title}</span>
											<span className='w-full truncate text-xs text-muted-foreground'>{item.format}</span>
											{dimmed ? <span className='sr-only'>{t("nav.completed")}</span> : null}
										</button>
										{/* beside the card's button, not in it: buttons can't nest. The box covers the poster, only the bar takes clicks */}
										<div
											className={cn(
												"pointer-events-none absolute inset-x-0 top-0 flex aspect-2/3 items-end p-1.5 transition-[filter]",
												dimmed && "brightness-60 group-hover:brightness-100 group-has-focus-visible:brightness-100",
											)}>
											<RecommendationVote mediaId={mediaId} item={item} disabled={!canVote} onError={setVoteError} />
										</div>
									</div>
								</TitleCardMenu>
							</li>
						);
					}),
				)}
			</ChevronScroller>
			<PostError error={voteError} />
		</>
	);
}

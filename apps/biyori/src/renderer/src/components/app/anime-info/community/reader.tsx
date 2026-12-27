import { useTranslation } from "@biyori/translations/react";
import { ArrowUpToLineIcon, ExternalLinkIcon, StarIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import type { CommunityReview, CommunityThread, ReviewRating } from "@/lib/schemas/community";
import { CommunityHtml } from "@/mainview/components/app/shared/community-html";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { Button } from "@/mainview/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/mainview/components/ui/dialog";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import { Author, COMMUNITY_QUERY, CommentEditor, Comments, LoadError, PostError, useHasReplyDraft, useLike } from "./comments";
import { useDiscardReply } from "./discard-reply";
import { SCORE_STAR } from "./sections";

export type ReaderTarget = { kind: "review"; review: CommunityReview; mediaId: number } | { kind: "thread"; thread: CommunityThread; mediaId: number };

const openUrl = (url: string) => void desktopRpc.request.openExternal({ url });

export function CommunityReader({ target, onClose }: { target: ReaderTarget | null; onClose: () => void }) {
	const { t } = useTranslation();
	// the last target stays rendered while the panel slides out
	const [last, setLast] = useState(target);
	if (target && target !== last) {
		setLast(target);
	}
	const shown = target ?? last;
	const discardReply = useDiscardReply(target?.kind === "thread" ? target.thread.id : undefined, onClose);
	const siteUrl = shown?.kind === "review" ? shown.review.siteUrl : shown?.thread.siteUrl;

	return (
		<Dialog
			open={target !== null}
			onOpenChange={(open) => {
				if (!open) {
					discardReply.close();
				}
			}}>
			<DialogContent from='right' className='flex max-w-[min(660px,calc(100%-2rem))] flex-col gap-0 p-0 sm:max-w-[min(660px,calc(100%-2rem))]'>
				{shown && (
					<>
						<div className='flex items-center justify-between gap-2 border-b py-2 pr-11 pl-[1.857rem]'>
							<DialogTitle className='min-w-0 truncate leading-normal' title={shown.kind === "thread" ? shown.thread.title : undefined}>
								{shown.kind === "review" ? t("community.review") : t("community.threadTitle", { title: shown.thread.title })}
							</DialogTitle>
							<Button
								type='button'
								variant='ghost'
								size='icon-sm'
								aria-label={t("community.openOnAnilist")}
								title={t("community.openOnAnilist")}
								onClick={() => siteUrl && openUrl(siteUrl)}>
								<ExternalLinkIcon />
							</Button>
						</div>
						<Scroller key={shown.kind === "review" ? `review-${shown.review.id}` : `thread-${shown.thread.id}`}>
							<PanelBoundary>
								<div className='flex flex-col gap-3 p-[1.857rem]'>
									{shown.kind === "review" ? <ReviewView review={shown.review} mediaId={shown.mediaId} /> : <ThreadView thread={shown.thread} mediaId={shown.mediaId} />}
								</div>
							</PanelBoundary>
						</Scroller>
					</>
				)}
			</DialogContent>
			{discardReply.dialog}
		</Dialog>
	);
}

/** The sheet's scrolling body with its back-to-top button. */
function Scroller({ children }: { children: ReactNode }) {
	const { t } = useTranslation();
	const viewport = useRef<HTMLDivElement>(null);
	const [far, setFar] = useState(false);
	const toTop = () => {
		// the button unmounts on the way up, so focus moves to what it scrolls
		viewport.current?.focus({ preventScroll: true });
		viewport.current?.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
	};
	return (
		<div
			className='relative min-h-0 flex-1'
			onScrollCapture={(event) => {
				const element = event.target;
				if (element === viewport.current && element instanceof HTMLElement) {
					setFar(element.scrollTop > element.clientHeight);
				}
			}}>
			<ScrollArea viewportRef={viewport} gutter={false}>
				{children}
			</ScrollArea>
			{far && (
				<Button
					type='button'
					variant='secondary'
					size='icon'
					className='absolute right-4 bottom-4 rounded-md border-border shadow-md'
					aria-label={t("community.backToTop")}
					title={t("community.backToTop")}
					onClick={toTop}>
					<ArrowUpToLineIcon />
				</Button>
			)}
		</div>
	);
}

/** One line between the post and its comments that sticks to the top once scrolled past. It opens into the editor and stays open while there is something unsent. */
function ReplyBar({ threadId, mediaId, locked }: { threadId: number; mediaId: number; locked: boolean }) {
	const { t } = useTranslation();
	const hasDraft = useHasReplyDraft(threadId);
	const [opened, setOpened] = useState(false);
	const [asked, setAsked] = useState(false);
	const refocus = useRef(false);
	const bar = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (asked) {
			// opened at the lower edge, the buttons would be out of sight
			bar.current?.scrollIntoView({ block: "nearest" });
		}
	}, [asked]);
	return (
		<div ref={bar} className={cn("-mx-[1.857rem] border-y bg-popover px-[1.857rem] py-2.5", !locked && "sticky top-0 z-10")}>
			{locked ? (
				<p className='text-sm text-muted-foreground'>{t("community.locked")}</p>
			) : opened || hasDraft ? (
				// focus latches it open, so a restored draft that posts still collapses through onDone
				<div className='[&_textarea]:max-h-[30vh]' onFocus={() => setOpened(true)}>
					<CommentEditor
						threadId={threadId}
						mediaId={mediaId}
						autoFocus={asked}
						onDone={() => {
							refocus.current = true;
							setAsked(false);
							setOpened(false);
						}}
					/>
				</div>
			) : (
				<button
					type='button'
					ref={(node) => {
						if (node && refocus.current) {
							refocus.current = false;
							node.focus();
						}
					}}
					className='w-full cursor-text rounded-lg border border-input px-2.5 py-1.5 text-left text-sm text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30'
					onClick={() => {
						setAsked(true);
						setOpened(true);
					}}>
					{t("community.writeReply")}
				</button>
			)}
		</div>
	);
}

function ReviewView({ review, mediaId }: { review: CommunityReview; mediaId: number }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	// `review` is a snapshot taken when the card was clicked
	const [vote, setVote] = useState({ rating: review.rating, ratingAmount: review.ratingAmount, userRating: review.userRating });
	const rate = trpc.community.rateReview.useMutation({
		retry: false,
		onSuccess: (result, input) => {
			setVote(result);
			const patch = (items: CommunityReview[]) => items.map((item) => (item.id === input.id ? { ...item, ...result } : item));
			utils.community.social.setData({ mediaId }, (data) => data && { ...data, reviews: { ...data.reviews, items: patch(data.reviews.items) } });
			utils.community.reviews.setInfiniteData({ mediaId }, (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: patch(page.items) })) });
		},
	});
	const toggle = (rating: ReviewRating) => rate.mutate({ id: review.id, rating: vote.userRating === rating ? "NO_VOTE" : rating });

	return (
		<>
			<h3 className='text-[1.571rem] leading-tight font-semibold tracking-tight wrap-anywhere'>{review.summary}</h3>
			<Author user={review.user} createdAt={review.createdAt}>
				{review.score > 0 && (
					<span className='relative ml-auto flex shrink-0 items-center gap-1 tabular-nums'>
						<StarIcon className={cn("size-3.5", SCORE_STAR)} aria-hidden />
						<span className='sr-only'>{t("anime.score")}</span>
						{review.score}
					</span>
				)}
			</Author>
			<p className='text-xs text-muted-foreground tabular-nums'>{t("community.likedBy", { rating: vote.rating, total: vote.ratingAmount })}</p>
			<CommunityHtml html={review.html} />
			<div className='flex gap-2 border-t pt-3'>
				<Button
					type='button'
					size='sm'
					variant={vote.userRating === "UP_VOTE" ? "secondary" : "outline"}
					aria-pressed={vote.userRating === "UP_VOTE"}
					disabled={rate.isPending}
					onClick={() => toggle("UP_VOTE")}>
					<ThumbsUpIcon />
					{t("community.rateUp")}
				</Button>
				<Button
					type='button'
					size='sm'
					variant={vote.userRating === "DOWN_VOTE" ? "secondary" : "outline"}
					aria-pressed={vote.userRating === "DOWN_VOTE"}
					disabled={rate.isPending}
					onClick={() => toggle("DOWN_VOTE")}>
					<ThumbsDownIcon />
					{t("community.rateDown")}
				</Button>
			</div>
			<PostError error={rate.error} />
		</>
	);
}

function ThreadView({ thread, mediaId }: { thread: CommunityThread; mediaId: number }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const threadId = thread.id;
	const query = trpc.community.thread.useQuery({ threadId }, COMMUNITY_QUERY);
	const saved = trpc.community.savedThread.useQuery({ threadId }, COMMUNITY_QUERY).data;
	const detail = query.data ?? saved?.thread;
	const like = useLike({ id: threadId, type: "THREAD" }, (result) => {
		const patch = (items: CommunityThread[]) => items.map((item) => (item.id === threadId ? { ...item, likeCount: result.likeCount } : item));
		utils.community.thread.setData({ threadId }, (data) => data && { ...data, ...result });
		utils.community.social.setData({ mediaId }, (data) => data && { ...data, threads: { ...data.threads, items: patch(data.threads.items) } });
		utils.community.threads.setInfiniteData({ mediaId }, (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: patch(page.items) })) });
	});
	const subscribe = trpc.community.subscribe.useMutation({
		retry: false,
		onSuccess: (result) => utils.community.thread.setData({ threadId }, (data) => data && { ...data, ...result }),
	});
	const live = detail ?? thread;

	return (
		<>
			<h3 className='text-[1.571rem] leading-tight font-semibold tracking-tight wrap-anywhere'>{live.title}</h3>
			<Author user={live.user} createdAt={live.createdAt} />
			<p className='text-xs text-muted-foreground tabular-nums'>
				{[t("community.comments", { count: live.replyCount }), t("community.views", { count: live.viewCount }), t("community.likes", { count: live.likeCount })].join(" · ")}
			</p>
			{!detail ? (
				query.isError ? (
					<LoadError error={query.error} onRetry={() => void query.refetch()} />
				) : (
					<div className='flex flex-col gap-2'>
						<Skeleton className='h-3 w-full' />
						<Skeleton className='h-3 w-full' />
						<Skeleton className='h-3 w-3/4' />
						<Skeleton className='h-7 w-56' />
					</div>
				)
			) : (
				<>
					<CommunityHtml html={detail.html} />
					<div className='flex flex-wrap gap-2'>
						<Button
							type='button'
							size='sm'
							variant={detail.isLiked ? "secondary" : "outline"}
							aria-pressed={detail.isLiked}
							disabled={like.pending || !query.data}
							onClick={like.toggle}>
							{detail.isLiked ? t("community.unlike") : t("community.like")}
						</Button>
						<Button
							type='button'
							size='sm'
							variant='outline'
							disabled={subscribe.isPending || !query.data}
							onClick={() => subscribe.mutate({ threadId, subscribe: !detail.isSubscribed })}>
							{detail.isSubscribed ? t("community.unsubscribe") : t("community.subscribe")}
						</Button>
						<Button type='button' size='sm' variant='outline' onClick={() => openUrl(detail.siteUrl)}>
							{t("community.openOnAnilist")}
						</Button>
					</div>
					<PostError error={like.error ?? subscribe.error} />
					<ReplyBar threadId={threadId} mediaId={mediaId} locked={detail.isLocked} />
					{/* a control reached by keyboard stops below the sticky line, not under it */}
					<div className='[&_button]:scroll-mt-20'>
						<Comments threadId={threadId} mediaId={mediaId} locked={detail.isLocked} />
					</div>
				</>
			)}
		</>
	);
}

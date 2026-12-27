import { useTranslation } from "@biyori/translations/react";
import { useIsMutating, useMutationState, useQueryClient } from "@tanstack/react-query";
import { getMutationKey } from "@trpc/react-query";
import { HeartIcon } from "lucide-react";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import type { CommunityComment, CommunityLike, CommunityUser } from "@/lib/schemas/community";
import { CommunityHtml } from "@/mainview/components/app/shared/community-html";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/mainview/components/ui/alert-dialog";
import { Button } from "@/mainview/components/ui/button";
import { Image } from "@/mainview/components/ui/image";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { Textarea } from "@/mainview/components/ui/textarea";
import { insertComment, removeComment, replaceComment } from "@/mainview/lib/community-comments";
import { formatTimeAgo } from "@/mainview/lib/format-date";
import { draftKey, getDraft, setDraft, subscribeDrafts } from "@/mainview/lib/reply-drafts";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import { DiscardReplyDialog } from "./discard-reply";

/** No placeholder: the app default would show another thread's data while loading. */
export const COMMUNITY_QUERY = { staleTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false, placeholderData: undefined } as const;

export const timeAgo = (unixSeconds: number) => formatTimeAgo(new Date(unixSeconds * 1000).toISOString());

export function Author({ user, createdAt, children }: { user: CommunityUser; createdAt: number; children?: ReactNode }) {
	return (
		<div className='flex min-w-0 items-center gap-2 text-[0.893rem] text-muted-foreground'>
			<Image src={user.avatarUrl} alt='' className='size-6 shrink-0 rounded-md' />
			<span className='truncate font-medium text-foreground'>{user.name}</span>
			<span className='shrink-0'>{timeAgo(createdAt)}</span>
			{children}
		</div>
	);
}

export function LoadError({ error, onRetry }: { error: { message: string; data?: { code?: string } | null }; onRetry: () => void }) {
	const { t } = useTranslation();
	return (
		<div role='alert' className='flex items-center justify-between gap-2 text-sm text-muted-foreground'>
			<span>{error.data?.code === "UNAUTHORIZED" ? error.message : t("community.couldNotLoad")}</span>
			<Button type='button' size='sm' variant='outline' onClick={onRetry}>
				{t("common.retry")}
			</Button>
		</div>
	);
}

export function PostError({ error }: { error: { message: string } | null }) {
	const { t } = useTranslation();
	return error ? (
		<p role='alert' className='text-xs text-destructive'>
			{t("community.couldNotPost")}: {error.message}
		</p>
	) : null;
}

/** AniList only toggles, so a second send undoes the like. Pending is read from the mutation cache: it outlives the panel and is up to date at the click. */
export function useLike({ id, type }: CommunityLike, onSuccess: (result: { isLiked: boolean; likeCount: number }) => void) {
	const queryClient = useQueryClient();
	const sending = {
		mutationKey: getMutationKey(trpc.community.like),
		predicate: ({ state }: { state: { variables: unknown } }) => {
			const input = state.variables as CommunityLike | undefined;
			return input?.id === id && input.type === type;
		},
	};
	const pending = useIsMutating(sending) > 0;
	const like = trpc.community.like.useMutation({ retry: false, onSuccess });
	const toggle = () => {
		if (queryClient.isMutating(sending) === 0) {
			like.mutate({ id, type });
		}
	};
	return { toggle, pending, error: like.error };
}

/** An unsent reply to the thread itself; it stays until the post succeeds, so it also covers pending and failed. */
export const useHasReplyDraft = (threadId: number) => useSyncExternalStore(subscribeDrafts, () => getDraft(draftKey({ threadId })) !== undefined);

type Thread = { threadId: number; mediaId: number };

/** Writes a server answer into the cached comments and the thread's counts; nothing is refetched. */
function useCommentCache({ threadId, mediaId }: Thread) {
	const utils = trpc.useUtils();
	const pages = (change: (items: CommunityComment[], last: boolean) => CommunityComment[]) =>
		utils.community.comments.setInfiniteData(
			{ threadId },
			(data) => data && { ...data, pages: data.pages.map((page, index) => ({ ...page, items: change(page.items, index === data.pages.length - 1) })) },
		);
	const count = (by: number) => {
		const bump = <T extends { id: number; replyCount: number }>(thread: T): T => (thread.id === threadId ? { ...thread, replyCount: thread.replyCount + by } : thread);
		utils.community.thread.setData({ threadId }, (thread) => thread && bump(thread));
		utils.community.social.setData({ mediaId }, (data) => data && { ...data, threads: { ...data.threads, items: data.threads.items.map(bump) } });
		utils.community.threads.setInfiniteData({ mediaId }, (data) => data && { ...data, pages: data.pages.map((page) => ({ ...page, items: page.items.map(bump) })) });
	};
	return { pages, count };
}

type EditorProps = Thread & { parentCommentId?: number; comment?: CommunityComment; onDone?: () => void; autoFocus?: boolean };

/** Posts publicly, so the button is the only way to send: no Enter, no autosave, no retry. */
export function CommentEditor({ threadId, mediaId, parentCommentId, comment, onDone, autoFocus }: EditorProps) {
	const { t } = useTranslation();
	const target = { threadId, parentCommentId, id: comment?.id };
	const key = draftKey(target);
	const original = comment?.text ?? "";
	const [discarding, setDiscarding] = useState(false);
	const text = useSyncExternalStore(subscribeDrafts, () => getDraft(key)) ?? original;
	const username = trpc.account.status.useQuery().data?.username;
	const cache = useCommentCache({ threadId, mediaId });
	const queryClient = useQueryClient();
	const sending = {
		mutationKey: getMutationKey(trpc.community.saveComment),
		status: "pending" as const,
		predicate: (mutation: { state: { variables: unknown } }) => draftKey(mutation.state.variables as typeof target) === key,
	};
	// read from the mutation cache, so an editor reopened while its post is still on the way stays disabled
	const pending = useMutationState({ filters: sending }).length > 0;
	const save = trpc.community.saveComment.useMutation({
		retry: false,
		// offline it fails at once; the default would wait and post it later, even after Discard
		networkMode: "always",
		onSuccess: (saved, input) => {
			if (input.id === undefined) {
				cache.pages((items, last) => (input.parentCommentId === undefined && !last ? items : insertComment(items, saved, input.parentCommentId)));
				cache.count(1);
			} else {
				cache.pages((items) => replaceComment(items, saved.id, saved));
			}
			setDraft(draftKey(input));
		},
	});
	const submit = () => {
		if (queryClient.isMutating(sending) === 0) {
			save.mutate({ ...target, text }, { onSuccess: () => onDone?.() });
		}
	};
	const cancel = () => {
		setDiscarding(false);
		setDraft(key);
		save.reset();
		onDone?.();
	};
	const label = comment ? t("common.saveChanges") : t("community.postReply");

	return (
		<div className='flex flex-col gap-2'>
			<Textarea
				autoFocus={autoFocus}
				value={text}
				disabled={pending}
				aria-label={t("community.writeReply")}
				placeholder={t("community.writeReply")}
				onChange={(event) => setDraft(key, event.target.value === original ? undefined : event.target.value)}
			/>
			<div className='flex flex-wrap items-center justify-end gap-2'>
				<span className='mr-auto text-xs text-muted-foreground'>{t("community.postsAs", { name: username ?? "" })}</span>
				<Button type='button' size='sm' variant='ghost' disabled={pending || (!onDone && !text)} onClick={() => (text === original ? cancel() : setDiscarding(true))}>
					{t("common.cancel")}
				</Button>
				<Button type='button' size='sm' loading={pending} disabled={!text.trim()} onClick={submit}>
					{label}
				</Button>
			</div>
			<PostError error={save.error} />
			<DiscardReplyDialog open={discarding} onKeep={() => setDiscarding(false)} onDiscard={cancel} />
		</div>
	);
}

/** Its editors go with it, and so do those of its replies. */
function forgetDrafts(threadId: number, { id, replies }: CommunityComment): void {
	setDraft(draftKey({ threadId, id }));
	setDraft(draftKey({ threadId, parentCommentId: id }));
	for (const reply of replies) {
		forgetDrafts(threadId, reply);
	}
}

/** `saved`: from disk until AniList answers. AniList only toggles likes, so liking waits for the current state. */
function CommentRow({ comment, depth, locked, saved, threadId, mediaId }: Thread & { comment: CommunityComment; depth: number; locked: boolean; saved: boolean }) {
	const { t } = useTranslation();
	const [replying, setReplying] = useState(() => getDraft(draftKey({ threadId, parentCommentId: comment.id })) !== undefined);
	const [editing, setEditing] = useState(() => getDraft(draftKey({ threadId, id: comment.id })) !== undefined);
	const [confirming, setConfirming] = useState(false);
	const utils = trpc.useUtils();
	const cache = useCommentCache({ threadId, mediaId });
	const like = useLike({ id: comment.id, type: "THREAD_COMMENT" }, (result) => cache.pages((items) => replaceComment(items, comment.id, result)));
	const remove = trpc.community.deleteComment.useMutation({
		retry: false,
		onSuccess: (_, input) => {
			forgetDrafts(threadId, comment);
			cache.pages((items) => removeComment(items, input.id));
			cache.count(-1);
			if (depth === 0) {
				// later pages moved up by one: without a reload the next page would skip a comment
				void utils.community.comments.invalidate({ threadId });
			}
		},
	});

	return (
		<li className='flex flex-col gap-1.5'>
			<Author user={comment.user} createdAt={comment.createdAt} />
			{editing && !locked ? (
				<CommentEditor threadId={threadId} mediaId={mediaId} comment={comment} onDone={() => setEditing(false)} />
			) : (
				<CommunityHtml html={comment.html} className='text-[1rem] leading-[1.6]' />
			)}
			<div className='-ml-2.5 flex flex-wrap items-center gap-1'>
				<Button
					type='button'
					size='xs'
					variant='quiet'
					aria-pressed={comment.isLiked}
					aria-label={`${comment.isLiked ? t("community.unlike") : t("community.like")}, ${t("community.likes", { count: comment.likeCount })}`}
					disabled={like.pending || saved}
					onClick={like.toggle}>
					<HeartIcon className={cn(comment.isLiked && "fill-current")} />
					{comment.likeCount}
				</Button>
				{!locked && !comment.isLocked && (
					<Button type='button' size='xs' variant='quiet' aria-expanded={replying} onClick={() => setReplying(true)}>
						{t("community.reply")}
					</Button>
				)}
				{comment.mine && !locked && (
					<Button type='button' size='xs' variant='quiet' onClick={() => setEditing(true)}>
						{t("common.edit")}
					</Button>
				)}
				{comment.mine && (
					<Button
						type='button'
						size='xs'
						variant='quiet'
						onClick={() => {
							remove.reset();
							setConfirming(true);
						}}>
						{t("common.delete")}
					</Button>
				)}
			</div>
			<PostError error={like.error} />
			{replying && !locked && <CommentEditor threadId={threadId} mediaId={mediaId} parentCommentId={comment.id} onDone={() => setReplying(false)} />}
			{comment.replies.length > 0 && (
				<ul className={cn("flex flex-col gap-3", depth < 4 && "ml-2 border-l pl-3")}>
					{comment.replies.map((reply) => (
						<CommentRow key={reply.id} comment={reply} depth={depth + 1} locked={locked} saved={saved} threadId={threadId} mediaId={mediaId} />
					))}
				</ul>
			)}
			<AlertDialog open={confirming} onOpenChange={setConfirming}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t("community.deleteTitle")}</AlertDialogTitle>
						<AlertDialogDescription>{t("community.deleteDescription")}</AlertDialogDescription>
					</AlertDialogHeader>
					<PostError error={remove.error} />
					<AlertDialogFooter>
						<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
						<Button type='button' variant='destructive' loading={remove.isPending} onClick={() => remove.mutate({ id: comment.id }, { onSuccess: () => setConfirming(false) })}>
							{t("common.delete")}
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</li>
	);
}

export function Comments({ threadId, mediaId, locked }: Thread & { locked: boolean }) {
	const { t } = useTranslation();
	const query = trpc.community.comments.useInfiniteQuery(
		{ threadId },
		{ ...COMMUNITY_QUERY, initialCursor: 1, getNextPageParam: (last) => (last.hasNextPage ? last.page + 1 : undefined) },
	);

	const saved = trpc.community.savedThread.useQuery({ threadId }, COMMUNITY_QUERY).data?.comments;
	const pages = query.data?.pages ?? (saved ? [saved] : undefined);

	if (!pages) {
		return query.isError ? (
			<LoadError error={query.error} onRetry={() => void query.refetch()} />
		) : (
			<div className='flex flex-col gap-4'>
				{[0, 1, 2].map((row) => (
					<div key={row} className='flex flex-col gap-1.5'>
						<div className='flex items-center gap-2'>
							<Skeleton className='size-6 rounded-md' />
							<Skeleton className='h-3 w-32' />
						</div>
						<Skeleton className='h-3 w-full' />
						<Skeleton className='h-3 w-2/3' />
					</div>
				))}
			</div>
		);
	}

	// a comment posted here is appended to the last loaded page and can come back on a later one
	const comments = [...new Map(pages.flatMap((page) => page.items).map((comment) => [comment.id, comment])).values()];

	return (
		<div className='flex flex-col gap-3'>
			{comments.length === 0 && <p className='text-sm text-muted-foreground'>{t("community.noComments")}</p>}
			<ul className='flex flex-col gap-4'>
				{comments.map((comment) => (
					<CommentRow key={comment.id} comment={comment} depth={0} locked={locked} saved={!query.data} threadId={threadId} mediaId={mediaId} />
				))}
			</ul>
			{query.isError ? (
				<LoadError error={query.error} onRetry={() => void (query.data ? query.fetchNextPage() : query.refetch())} />
			) : (
				query.hasNextPage && (
					<Button type='button' size='sm' variant='outline' loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
						{t("community.moreComments")}
					</Button>
				)
			)}
		</div>
	);
}

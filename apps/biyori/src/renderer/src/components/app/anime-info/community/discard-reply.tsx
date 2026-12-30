import { useTranslation } from "@biyori/translations/react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { getMutationKey } from "@trpc/react-query";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { ConfirmDialog } from "@/mainview/components/app/confirm/dialog";
import { addAnimeInfoLeaveGuard } from "@/mainview/lib/anime-info-nav";
import { type DraftTarget, draftKey, setDraft, subscribeDrafts, unsentKeys } from "@/mainview/lib/reply-drafts";
import { trpc } from "@/mainview/trpc";

export function DiscardReplyDialog({ open, onKeep, onDiscard, description }: { open: boolean; onKeep: () => void; onDiscard: () => void; description?: string }) {
	const { t } = useTranslation();
	return (
		<ConfirmDialog
			open={open}
			onOpenChange={(next) => !next && onKeep()}
			title={t("community.discardTitle")}
			description={description ?? t("community.discardDescription")}
			cancelLabel={t("community.keepWriting")}
			confirmLabel={t("common.discard")}
			onConfirm={onDiscard}
		/>
	);
}

/** Text that is neither posted nor on its way, in one thread or anywhere. `isUnsent` reads it at the call, `unsent` with the render. */
export function useUnsentReply(threadId?: number) {
	const mutations = useQueryClient().getMutationCache();
	const keys = useCallback(() => {
		const sending = mutations.findAll({ mutationKey: getMutationKey(trpc.community.saveComment), status: "pending" });
		return unsentKeys(
			sending.map(({ state }) => draftKey(state.variables as DraftTarget)),
			threadId,
		);
	}, [mutations, threadId]);
	const subscribe = useCallback(
		(listener: () => void) => {
			const stops = [subscribeDrafts(listener), mutations.subscribe(listener)];
			return () => {
				for (const stop of stops) {
					stop();
				}
			};
		},
		[mutations],
	);
	const isUnsent = useCallback(() => keys().length > 0, [keys]);
	const discard = () => {
		for (const key of keys()) {
			setDraft(key);
		}
	};
	return { unsent: useSyncExternalStore(subscribe, isUnsent), isUnsent, discard };
}

/** Asks before unsent text in the open thread is lost: closing the panel or leaving the title. Quitting is UnsavedGuard's. */
export function useDiscardReply(threadId: number | undefined, onClose: () => void) {
	// no thread has id 0
	const { unsent, isUnsent, discard: discardDrafts } = useUnsentReply(threadId ?? 0);
	const [leaving, setLeaving] = useState<(() => void) | null>(null);
	const blocker = useBlocker({
		shouldBlockFn: ({ current, next }) =>
			isUnsent() && (next.pathname !== current.pathname || String((next.search as { id?: unknown }).id) !== String((current.search as { id?: unknown }).id)),
		enableBeforeUnload: false,
		withResolver: true,
	});

	useEffect(() => {
		if (!unsent) {
			return;
		}
		return addAnimeInfoLeaveGuard((leave) => (isUnsent() ? setLeaving(() => leave) : leave()));
	}, [unsent, isUnsent]);

	const keep = () => {
		setLeaving(null);
		if (blocker.status === "blocked") {
			blocker.reset();
		}
	};
	const discard = () => {
		discardDrafts();
		setLeaving(null);
		onClose();
		if (leaving) {
			leaving();
		} else if (blocker.status === "blocked") {
			blocker.proceed();
		}
	};

	return {
		close: () => (isUnsent() ? setLeaving(() => () => undefined) : onClose()),
		dialog: <DiscardReplyDialog open={leaving !== null || blocker.status === "blocked"} onKeep={keep} onDiscard={discard} />,
	};
}

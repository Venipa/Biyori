import { useTranslation } from "@biyori/translations/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { DiscardReplyDialog, useUnsentReply } from "@/mainview/components/app/anime-info/community/discard-reply";
import { askOpenForms } from "@/mainview/components/app/settings/settings-leave-guard";
import { hasUnsavedForms, subscribeUnsavedForms } from "@/mainview/lib/unsaved-forms";
import { trpc } from "@/mainview/trpc";

/** Always mounted: quitting, restarting and reloading ask here, whatever page is open. */
export function UnsavedGuard() {
	const { t } = useTranslation();
	const setUnsaved = trpc.desktop.setUnsaved.useMutation().mutate;
	const answered = trpc.desktop.unsavedAnswered.useMutation().mutate;
	const { unsent, isUnsent, discard } = useUnsentReply();
	const forms = useSyncExternalStore(subscribeUnsavedForms, hasUnsavedForms);
	const [asking, setAsking] = useState(false);
	const unsaved = unsent || forms;

	useEffect(() => {
		if (!unsaved) {
			return;
		}
		setUnsaved(true);
		const onBeforeUnload = (event: BeforeUnloadEvent) => {
			if (isUnsent() || hasUnsavedForms()) {
				event.preventDefault();
			}
		};
		window.addEventListener("beforeunload", onBeforeUnload);
		return () => {
			window.removeEventListener("beforeunload", onBeforeUnload);
			setUnsaved(false);
		};
	}, [unsaved, isUnsent, setUnsaved]);

	// the open forms ask with their own dialogs first; what is left is a reply whose panel is closed
	trpc.desktop.onAskUnsaved.useSubscription(undefined, {
		onData: () => askOpenForms(() => (isUnsent() ? setAsking(true) : answered())),
	});

	return (
		<DiscardReplyDialog
			open={asking}
			description={t("community.discardClosedDescription")}
			onKeep={() => setAsking(false)}
			onDiscard={() => {
				discard();
				setAsking(false);
				answered();
			}}
		/>
	);
}

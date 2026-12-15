import { useTranslation } from "@biyori/translations/react";
import { ListTreeIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useWatchConfirm } from "@/mainview/components/app/confirm/watch-actions";
import { HistoryImportChip } from "@/mainview/components/app/shared/history-import-progress";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { ServiceLogo, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { ActivityCenterPanel, type ActivityItems } from "@/mainview/components/app/shell/activity-center";
import { useSyncSummary } from "@/mainview/components/app/shell/toolbar";
import { Spinner } from "@/mainview/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { markActivitySeen, setActivityPanelOpen, toggleActivityPanel, useActivityPanelState, useActivitySeenAt } from "@/mainview/lib/activity-panel";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { trpc } from "@/mainview/trpc";

const EMPTY_LIVE: Array<{ source: string; title: string; body?: string }> = [];
const EMPTY_ITEMS: ActivityItems = [];

function ActivityFeed({
	open,
	pending,
	showPending,
	confirmPending,
	onSkip,
	onUpdate,
	onDismiss,
}: {
	open: boolean;
	pending: { title: string; episode: number } | null;
	showPending: boolean;
	confirmPending: boolean;
	onSkip: () => void;
	onUpdate: () => void;
	onDismiss: (id?: string) => void;
}) {
	const activityQuery = trpc.activity.snapshot.useQuery(undefined, {
		select: (snapshot) => (open ? snapshot : null),
	});
	const live = activityQuery.data?.live ?? EMPTY_LIVE;
	const items = activityQuery.data?.items ?? EMPTY_ITEMS;
	// the unread dots compare against the look before this opening; opening and closing both count as a look
	const seenAt = useActivitySeenAt();
	const [openedSeenAt, setOpenedSeenAt] = useState(seenAt);
	const [wasOpen, setWasOpen] = useState(open);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setOpenedSeenAt(seenAt);
		}
	}
	useEffect(() => {
		if (open) {
			markActivitySeen();
			return () => markActivitySeen();
		}
		return undefined;
	}, [open]);
	return (
		<PanelBoundary>
			<ActivityCenterPanel
				open={open}
				live={live}
				items={items}
				seenAt={openedSeenAt}
				pending={pending}
				showPending={showPending}
				confirmPending={confirmPending}
				onSkip={onSkip}
				onUpdate={onUpdate}
				onDismiss={onDismiss}
			/>
		</PanelBoundary>
	);
}

export function AppStatusBar() {
	const account = trpc.account.status.useQuery().data;
	const { line: syncLine } = useSyncSummary();
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const lastSuccessAt = useRef<number | null>(null);
	const listRevision = useRef(0);
	const { open, watchConfirmPromoted } = useActivityPanelState();
	const { pending, confirm, skip } = useWatchConfirm();
	const dismiss = trpc.activity.dismiss.useMutation();
	const statusQuery = trpc.anilist.syncStatus.useQuery();
	const noticeQuery = trpc.notice.current.useQuery();
	const hasLive =
		trpc.activity.snapshot.useQuery(undefined, {
			select: (snapshot) => snapshot.live.length > 0,
		}).data ?? false;
	trpc.anilist.onSyncStatus.useSubscription(undefined, {
		onData: (snapshot) => {
			utils.anilist.syncStatus.setData(undefined, snapshot);
			const listChanged = snapshot.listRevision !== listRevision.current && snapshot.listRevision > 0;
			listRevision.current = snapshot.listRevision;
			const successChanged = snapshot.lastSuccessAt != null && snapshot.lastSuccessAt !== lastSuccessAt.current;
			if (successChanged) {
				lastSuccessAt.current = snapshot.lastSuccessAt;
				void invalidateAnimeQueries(utils, "synced");
				void utils.anilist.status.invalidate();
			} else if (listChanged) {
				void invalidateAnimeQueries(utils, "list");
			}
		},
	});
	trpc.notice.onNotice.useSubscription(undefined, {
		onData: (notice) => {
			utils.notice.current.setData(undefined, notice);
		},
	});
	trpc.activity.onChange.useSubscription(undefined, {
		onData: (snapshot) => {
			utils.activity.snapshot.setData(undefined, snapshot);
		},
	});
	const snapshot = statusQuery.data;
	const notice = noticeQuery.data;
	const syncing = snapshot?.phase === "running";
	const failed = snapshot?.phase === "error";
	const running = syncing || Boolean(notice?.busy) || hasLive;
	const message = syncing || failed ? (snapshot?.message ?? "") : notice?.busy ? (notice.message ?? "") : snapshot?.message || notice?.message || "";
	const showPending = Boolean(pending) && watchConfirmPromoted;

	useEffect(() => {
		if (!open) {
			return;
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") {
				return;
			}
			// handled: the title page behind must not also step back on the same key
			event.preventDefault();
			setActivityPanelOpen(false);
		};
		const onPointerDown = (event: PointerEvent) => {
			const target = event.target;
			if (!(target instanceof Element)) {
				return;
			}
			if (target.closest("[data-activity-root], [data-activity-toggle], [role=menu]")) {
				return;
			}
			setActivityPanelOpen(false);
		};
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("pointerdown", onPointerDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("pointerdown", onPointerDown);
		};
	}, [open]);

	return (
		<div className='relative z-40'>
			<ActivityFeed
				open={open}
				pending={pending}
				showPending={showPending}
				confirmPending={confirm.isPending}
				onSkip={() => {
					void skip.mutateAsync();
				}}
				onUpdate={() => {
					void confirm.mutateAsync();
				}}
				onDismiss={(id) => {
					dismiss.mutate({ id });
				}}
			/>
			<div className='flex h-6 shrink-0 items-stretch border-t bg-muted/40 text-[0.6875rem] leading-none'>
				<Tooltip>
					<TooltipTrigger render={<div className='flex w-7 shrink-0 cursor-default items-center justify-center border-r' />}>
						{running ? (
							<Spinner size='xs' color='foreground' aria-hidden />
						) : account?.connected ? (
							<ServiceLogo service={account.service} className='size-3.5' />
						) : (
							<ListTreeIcon className='size-3.5 text-muted-foreground' />
						)}
					</TooltipTrigger>
					<TooltipContent side='top' align='start'>
						{account?.connected ? `${serviceLabel(account.service)} · ${syncLine}` : t("shell.notSignedIn")}
					</TooltipContent>
				</Tooltip>
				<button
					type='button'
					data-activity-toggle
					aria-label={open ? t("shell.closeActivityCenter") : t("shell.openActivityCenter")}
					aria-expanded={open}
					className='flex min-w-0 flex-1 cursor-pointer items-center px-1.5 text-left leading-tight'
					onClick={() => {
						toggleActivityPanel();
					}}>
					<p role='status' aria-live='polite' className={failed ? "min-w-0 truncate text-destructive" : "min-w-0 truncate text-muted-foreground"}>
						{message}
					</p>
				</button>
				<HistoryImportChip />
			</div>
		</div>
	);
}

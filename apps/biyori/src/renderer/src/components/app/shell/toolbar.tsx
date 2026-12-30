import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import type { inferRouterOutputs } from "@trpc/server";
import { ArrowLeftRightIcon, CheckIcon, ExternalLinkIcon, LogOutIcon, RefreshCwIcon, SettingsIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { profileInitials } from "@/lib/profile-initials";
import { AccountAvatar, openServiceProfile, ServiceLogo, ServiceSwitchDialog, serviceLabel, useListServices } from "@/mainview/components/app/shell/account-avatar";
import { activityNeedsUser, isNewTitle } from "@/mainview/components/app/shell/activity-center";
import { ReauthDialog } from "@/mainview/components/app/shell/reauth-dialog";
import { ServicePrefsDialog } from "@/mainview/components/app/shell/service-prefs-dialog";
import { Button } from "@/mainview/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/mainview/components/ui/dropdown-menu";
import { Spinner } from "@/mainview/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { toggleActivityPanel, useActivityPanelState, useActivitySeenAt } from "@/mainview/lib/activity-panel";
import { useDisconnect } from "@/mainview/lib/hooks/use-disconnect";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";

const titleButtonClass = "h-full rounded-none border-0 px-2 active:translate-y-0 [&_svg]:transition-transform [&_svg]:duration-150 [&_svg]:ease-out active:[&_svg]:scale-90";

function ActivityBell({ swing, unread }: { swing: boolean; unread: boolean }) {
	if (!unread) {
		return (
			<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' strokeLinecap='round' strokeLinejoin='round' aria-hidden className='size-4'>
				<path d='M10.268 21a2 2 0 0 0 3.464 0' />
				<path d='M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326' />
			</svg>
		);
	}
	return (
		<svg viewBox='0 0 24 24' aria-hidden className='size-4'>
			<path
				d='M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326'
				strokeWidth='1.75'
				strokeLinecap='round'
				strokeLinejoin='round'
				className='fill-destructive stroke-destructive/55'
			/>
			<circle cx='12' cy='21' r='2.35' className={swing ? "bell-clapper fill-destructive" : "fill-destructive"} />
		</svg>
	);
}

function ActivityTitleButton() {
	const { t } = useTranslation();
	const { open } = useActivityPanelState();
	const seenAt = useActivitySeenAt();
	const feed = trpc.activity.snapshot.useQuery(undefined, {
		select: (snapshot) => ({ needs: snapshot.items.filter(activityNeedsUser).length, newest: snapshot.items.find((row) => !isNewTitle(row))?.createdAt ?? "" }),
	}).data;
	const needs = feed?.needs ?? 0;
	const newest = feed?.newest ?? "";
	// something arrived since the last look at the feed (5A: a dot; the number counts only what waits on the user)
	const unread = !open && newest !== "" && newest > seenAt;
	const [swungFor, setSwungFor] = useState(newest);
	const [swingId, setSwingId] = useState(0);
	if (newest !== swungFor) {
		setSwungFor(newest);
		if (unread && swungFor !== "") {
			setSwingId((value) => value + 1);
		}
	}
	const label = open ? t("shell.closeActivityCenter") : t("shell.openActivityCenter");

	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant='ghost'
						data-activity-toggle
						aria-label={needs > 0 ? `${label} (${t("shell.activityNeedsCount", { count: needs })})` : label}
						aria-expanded={open}
						className={titleButtonClass}
						onClick={() => {
							toggleActivityPanel();
						}}
					/>
				}>
				<span className='relative'>
					<ActivityBell key={swingId} swing={swingId > 0} unread={unread} />
					{needs > 0 ? (
						<span className='absolute -top-1.5 -right-2 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-primary px-0.5 text-[0.5625rem] leading-none font-semibold text-primary-foreground ring-2 ring-card'>
							{needs > 9 ? "9+" : needs}
						</span>
					) : null}
				</span>
			</TooltipTrigger>
			<TooltipContent>{open ? t("shell.closeActivity") : needs > 0 ? t("shell.activityNeedsCount", { count: needs }) : t("shell.activity")}</TooltipContent>
		</Tooltip>
	);
}

type SyncSnapshot = inferRouterOutputs<AppRouter>["anilist"]["syncStatus"];
type RingState = { kind: "idle" } | { kind: "starting" } | { kind: "counting"; percent: number } | { kind: "done" } | { kind: "failed" };

const DONE_MS = 1100;

/** Live sync state for the avatar ring; "done" plays once when a running sync ends with a new success. */
function useSyncRing(): { snapshot: SyncSnapshot | undefined; ring: RingState } {
	const initial = trpc.anilist.syncStatus.useQuery().data;
	const [live, setLive] = useState<SyncSnapshot | undefined>();
	trpc.anilist.onSyncStatus.useSubscription(undefined, { onData: setLive });
	const snapshot = live ?? initial;
	const [seenSuccess, setSeenSuccess] = useState<number | null | undefined>(undefined);
	const [doneKey, setDoneKey] = useState(0);
	const [doneUntil, setDoneUntil] = useState(0);
	const success = snapshot?.lastSuccessAt ?? null;
	if (snapshot && success !== seenSuccess) {
		setSeenSuccess(success);
		if (seenSuccess !== undefined && success != null) {
			setDoneKey((value) => value + 1);
			setDoneUntil(Date.now() + DONE_MS);
		}
	}
	const [, rerender] = useState(0);
	useEffect(() => {
		if (doneKey === 0) {
			return;
		}
		const timer = window.setTimeout(() => rerender((value) => value + 1), DONE_MS);
		return () => window.clearTimeout(timer);
	}, [doneKey]);
	if (snapshot?.phase === "running") {
		const { processed, total } = snapshot;
		return { snapshot, ring: total && processed != null ? { kind: "counting", percent: Math.min(100, (processed / total) * 100) } : { kind: "starting" } };
	}
	if (snapshot?.phase === "error") {
		return { snapshot, ring: { kind: "failed" } };
	}
	return { snapshot, ring: Date.now() < doneUntil ? { kind: "done" } : { kind: "idle" } };
}

function syncAgo(at: number | null | undefined, locale: string): string | null {
	if (at == null) {
		return null;
	}
	const seconds = Math.round((at - Date.now()) / 1000);
	const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
	if (seconds > -60) {
		return format.format(0, "second");
	}
	if (seconds > -3600) {
		return format.format(Math.round(seconds / 60), "minute");
	}
	if (seconds > -86400) {
		return format.format(Math.round(seconds / 3600), "hour");
	}
	return format.format(Math.round(seconds / 86400), "day");
}

/** The active service's sync state as one line ("Last synced 4 minutes ago", "Syncing Kitsu… 312 / 505", "Sync failed: …"). */
export function useSyncSummary(): { snapshot: SyncSnapshot | undefined; ring: RingState; line: string } {
	const { t, i18n } = useTranslation();
	const service = trpc.account.status.useQuery().data?.service ?? "anilist";
	const { snapshot, ring } = useSyncRing();
	const ago = syncAgo(snapshot?.lastSuccessAt, i18n.language);
	const line =
		ring.kind === "starting"
			? t("shell.syncingService", { service: serviceLabel(service) })
			: ring.kind === "counting"
				? t("shell.syncingCount", { service: serviceLabel(service), processed: snapshot?.processed ?? 0, total: snapshot?.total ?? 0 })
				: ring.kind === "failed"
					? t("shell.syncFailed", { message: snapshot?.message || t("shell.failed") })
					: ago
						? t("shell.lastSynced", { when: ago })
						: t("shell.notSyncedYet");
	return { snapshot, ring, line };
}

/** Ring around the 24 px avatar: a stretching arc while the count is unknown, a fill with it, green collapse into the dot when done. */
function SyncRing({ ring }: { ring: RingState }) {
	if (ring.kind === "idle") {
		return null;
	}
	const counting = ring.kind === "counting";
	return (
		<svg
			viewBox='0 0 32 32'
			aria-hidden
			// key: each new state restarts its animation (the done collapse plays once)
			key={ring.kind}
			className={cn("pointer-events-none absolute -top-1 -left-1 size-8 overflow-visible", ring.kind === "done" && "sync-ring-collapse")}>
			{ring.kind === "starting" || counting ? <circle cx='16' cy='16' r='14.5' pathLength={100} fill='none' strokeWidth='2' className='stroke-foreground/15' /> : null}
			<g className={ring.kind === "starting" ? "sync-ring-spin" : undefined}>
				<circle
					cx='16'
					cy='16'
					r='14.5'
					pathLength={100}
					fill='none'
					strokeWidth='2'
					strokeLinecap='round'
					transform='rotate(-90 16 16)'
					className={cn(
						ring.kind === "starting" && "sync-ring-stretch stroke-foreground",
						counting && "stroke-foreground transition-[stroke-dasharray] duration-300 ease-out",
						ring.kind === "done" && "stroke-emerald-500",
						ring.kind === "failed" && "stroke-destructive",
					)}
					style={{ strokeDasharray: counting ? `${Math.max(ring.percent, 3)} 100` : ring.kind === "starting" ? undefined : "100 100" }}
				/>
			</g>
		</svg>
	);
}

function AccountButton() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const utils = trpc.useUtils();
	const statusQuery = trpc.account.status.useQuery();
	const disconnect = useDisconnect();
	const authorize = trpc.anilist.authorize.useMutation();
	const sync = trpc.anilist.sync.useMutation();
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const { rows, choose } = useListServices();
	const { snapshot, ring, line: syncLine } = useSyncSummary();
	const service = statusQuery.data?.service ?? "anilist";
	const connected = Boolean(statusQuery.data?.connected);
	const username = statusQuery.data?.username?.trim() ?? "";
	const avatarUrl = statusQuery.data?.avatarUrl?.trim() || null;
	const initials = profileInitials(username);
	const label = connected && username ? username : t("shell.account");
	const signingOut = disconnect.isPending || setSettings.isPending;
	const running = snapshot?.phase === "running";

	function openProfile(): void {
		if (!username) {
			return;
		}
		openServiceProfile(service, username, statusQuery.data?.id);
	}

	function logOut(): void {
		window.setTimeout(() => {
			void (async () => {
				await disconnect.mutateAsync();
				await setSettings.mutateAsync({ onboardingComplete: false });
				await utils.account.status.invalidate();
				await utils.anilist.status.invalidate();
				void navigate({ to: "/onboarding" });
			})();
		}, 0);
	}

	return (
		<DropdownMenu>
			<Tooltip>
				<TooltipTrigger
					render={<DropdownMenuTrigger render={<Button variant='ghost' aria-label={label} aria-haspopup='menu' className={titleButtonClass} disabled={signingOut} />} />}>
					<span className='relative transition-transform duration-150 ease-out group-active/button:scale-90'>
						<AccountAvatar
							initials={initials}
							avatarUrl={avatarUrl}
							className='size-6 text-[0.6875rem] transition-shadow group-hover/button:ring-foreground/30 group-data-popup-open/button:ring-2 group-data-popup-open/button:ring-primary'
						/>
						{connected ? <SyncRing ring={ring} /> : null}
						{connected ? (
							<span
								key={ring.kind === "done" ? "pop" : "dot"}
								className={cn(
									"absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-background transition-opacity",
									ring.kind === "failed" ? "bg-destructive" : "bg-emerald-500",
									(ring.kind === "starting" || ring.kind === "counting") && "opacity-0",
									ring.kind === "done" && "sync-dot-pop",
								)}
							/>
						) : null}
					</span>
				</TooltipTrigger>
				<TooltipContent>{connected ? syncLine : label}</TooltipContent>
			</Tooltip>
			<DropdownMenuContent align='end' className='min-w-72'>
				<DropdownMenuGroup>
					<DropdownMenuItem
						className='gap-3 bg-muted/50 p-2'
						onClick={() => {
							if (connected) {
								openProfile();
							} else {
								void authorize.mutateAsync();
							}
						}}>
						<AccountAvatar initials={initials} avatarUrl={avatarUrl} className='size-10 shrink-0 text-sm' />
						<span className='flex min-w-0 flex-1 flex-col'>
							<span className='truncate text-sm font-medium'>{connected && username ? username : t("shell.notSignedIn")}</span>
							<span className='flex items-center gap-1 truncate text-xs text-muted-foreground'>
								{connected ? <span className='size-1.5 rounded-full bg-emerald-500' /> : null}
								{connected ? serviceLabel(service) : t("shell.connectAnilist")}
							</span>
						</span>
						<ExternalLinkIcon className='text-muted-foreground' />
					</DropdownMenuItem>
				</DropdownMenuGroup>
				{connected ? (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuGroup>
							<DropdownMenuItem disabled={running || sync.isPending} onClick={() => void sync.mutateAsync()}>
								{running || sync.isPending ? <Spinner size='sm' /> : <RefreshCwIcon />}
								<span className='flex min-w-0 flex-col'>
									<span>{t("shell.syncNow")}</span>
									<span className={cn("truncate text-xs text-muted-foreground", ring.kind === "failed" && "text-destructive")}>{syncLine}</span>
								</span>
							</DropdownMenuItem>
						</DropdownMenuGroup>
					</>
				) : null}
				<DropdownMenuSeparator />
				<DropdownMenuGroup>
					<DropdownMenuSub>
						<DropdownMenuSubTrigger>
							<ArrowLeftRightIcon />
							{t("shell.switchListService")}
						</DropdownMenuSubTrigger>
						<DropdownMenuSubContent className='min-w-64'>
							{rows.map((row) => (
								<DropdownMenuItem key={row.service} className='gap-3' onClick={() => choose(row)}>
									<ServiceLogo service={row.service} />
									<span className='flex min-w-0 flex-1 flex-col'>
										<span>{serviceLabel(row.service)}</span>
										<span className='truncate text-xs text-muted-foreground'>
											{row.state === "active" ? username || t("shell.activeService") : row.state === "saved" ? t("shell.savedLoginRow") : t("shell.notConnectedRow")}
										</span>
									</span>
									{row.state === "active" ? <CheckIcon className='text-muted-foreground' /> : null}
								</DropdownMenuItem>
							))}
						</DropdownMenuSubContent>
					</DropdownMenuSub>
					<DropdownMenuItem
						onClick={() => {
							void navigate({ to: "/app/settings/services" });
						}}>
						<SettingsIcon />
						{t("shell.accountSettings")}
					</DropdownMenuItem>
				</DropdownMenuGroup>
				{connected ? (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuGroup>
							<DropdownMenuItem
								variant='destructive'
								disabled={signingOut}
								onClick={() => {
									logOut();
								}}>
								<LogOutIcon />
								{t("shell.logOut")}
							</DropdownMenuItem>
						</DropdownMenuGroup>
					</>
				) : null}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
/** keep in sync with --app-toolbar-height in index.css */
export const APP_TOOLBAR_HEIGHT = 32;
export function AppToolbar() {
	return (
		<TooltipProvider delay={400}>
			<div className='app-region-no-drag flex h-full shrink-0 items-stretch' style={{ height: `${APP_TOOLBAR_HEIGHT}px` }}>
				<ActivityTitleButton />
				<AccountButton />
				<ReauthDialog />
				<ServicePrefsDialog />
				<ServiceSwitchDialog />
			</div>
		</TooltipProvider>
	);
}

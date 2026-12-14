import { t, useTranslation } from "@biyori/translations/react";
import { ArrowLeftRightIcon, ExternalLinkIcon, PlusIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import AnilistIcon from "@/assets/anilist.svg?react";
import KitsuIcon from "@/assets/kitsu.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { type AnilistScoreFormat, parseScoreFormat } from "@/lib/anilist-score";
import { profileInitials } from "@/lib/profile-initials";
import { AnilistTokenForm } from "@/mainview/components/app/onboarding/anilist-token-form";
import { KitsuSignInForm } from "@/mainview/components/app/settings/kitsu-sign-in-dialog";
import { ServicePrefsCard } from "@/mainview/components/app/settings/service-prefs-card";
import { AccountAvatar, type AccountService, openServiceProfile, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/mainview/components/ui/card";
import { Spinner } from "@/mainview/components/ui/spinner";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

function ServiceLogo({ service, className }: { service: AccountService; className?: string }) {
	const Logo = service === "myanimelist" ? MyAnimeListIcon : service === "kitsu" ? KitsuIcon : AnilistIcon;
	return <Logo className={cn("size-4 shrink-0", className)} aria-hidden />;
}

const LIST_SERVICES: readonly { id: AccountService; beta: boolean }[] = [
	{ id: "anilist", beta: false },
	{ id: "myanimelist", beta: true },
	{ id: "kitsu", beta: true },
];

function scoreFormatLabel(format: AnilistScoreFormat): string {
	switch (format) {
		case "POINT_10_DECIMAL":
			return t("settings.services.scoreFormatPoint10Decimal");
		case "POINT_10":
			return t("settings.services.scoreFormatPoint10");
		case "POINT_5":
			return t("settings.services.scoreFormatPoint5");
		default:
			return t("settings.services.scoreFormatPoint100");
	}
}

/** Step attached under a service row (the row turns into a tinted panel), lined up with the service name. */
function RowStep({ tone, children }: { tone?: "error"; children: ReactNode }) {
	return <div className={cn("mr-2 ml-9 border-t py-3 text-sm text-muted-foreground", tone === "error" && "border-destructive/20 text-destructive")}>{children}</div>;
}

export function ServicesPanel() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	// one row at a time opens its inline step: confirm a saved-login switch, the Kitsu sign-in form or the AniList token form
	const [expanded, setExpanded] = useState<{ id: AccountService; kind: "switch" | "kitsu" | "token" } | null>(null);
	const [waitingFor, setWaitingFor] = useState<AccountService | null>(null);
	// the login finishes in the browser; poll until the deep link lands (a switch relaunches the app)
	const statusQuery = trpc.account.status.useQuery(undefined, { refetchInterval: waitingFor ? 2000 : false });
	const connectMal = trpc.account.connectMal.useMutation();
	const authorizeAnilist = trpc.anilist.authorize.useMutation();
	// services with a saved login that still works switch without signing in again
	const storedLogins = trpc.account.storedLogins.useQuery().data ?? [];
	const switchToStored = trpc.account.switchToStored.useMutation();
	const disconnect = trpc.account.disconnect.useMutation({
		onSuccess: async () => {
			await Promise.all([utils.account.status.invalidate(), utils.anilist.status.invalidate()]);
		},
	});
	const status = statusQuery.data;
	const connected = Boolean(status?.connected);
	const service = status?.service ?? "anilist";
	const username = status?.username?.trim() ?? "";
	const format = parseScoreFormat(status?.scoreFormat);
	const loginError = status?.loginError ?? connectMal.error?.message ?? authorizeAnilist.error?.message ?? null;
	const busy = waitingFor != null || expanded != null;

	async function startLogin(target: AccountService): Promise<void> {
		setWaitingFor(target);
		if (target === "myanimelist") {
			await connectMal.mutateAsync();
		} else {
			await authorizeAnilist.mutateAsync();
		}
	}

	function connect(id: AccountService): void {
		if (id === "kitsu") {
			setExpanded({ id, kind: "kitsu" });
		} else {
			void startLogin(id);
		}
	}

	const rows = LIST_SERVICES.filter(({ id }) => !connected || id !== service);

	return (
		<>
			{connected ? (
				<Card>
					<CardContent className='flex flex-col gap-3'>
						<div className='flex flex-wrap items-center gap-4'>
							<AccountAvatar initials={profileInitials(username)} avatarUrl={status?.avatarUrl?.trim() || null} className='size-12 shrink-0' />
							<div className='min-w-0 flex-1'>
								<p className='flex items-center gap-2 truncate text-base font-semibold'>
									<ServiceLogo service={service} />
									{username || serviceLabel(service)}
								</p>
								<p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
									<span className='size-1.5 rounded-full bg-emerald-500' />
									{t("settings.services.activeService", { service: serviceLabel(service) })}
								</p>
							</div>
							{username ? (
								<Button type='button' variant='ghost' onClick={() => openServiceProfile(service, username, status?.id)}>
									<ExternalLinkIcon />
									{t("settings.services.viewProfile", { service: serviceLabel(service) })}
								</Button>
							) : null}
							<Button type='button' variant='outline' disabled={disconnect.isPending} onClick={() => void disconnect.mutateAsync()}>
								{t("onboarding.disconnect")}
							</Button>
						</div>
						{disconnect.error ? <p className='text-sm text-destructive'>{disconnect.error.message}</p> : null}
					</CardContent>
				</Card>
			) : null}
			<Card>
				<CardHeader className='px-6'>
					<CardTitle>{connected ? t("settings.services.otherTitle") : t("settings.services.connectTitle")}</CardTitle>
					<CardDescription>{connected ? t("settings.services.otherDescription") : t("settings.services.connectDescription")}</CardDescription>
				</CardHeader>
				<CardContent className='flex flex-col gap-1 px-4'>
					{rows.map(({ id, beta }) => {
						const saved = connected && storedLogins.includes(id);
						const unavailable = id === "myanimelist" && !status?.malAvailable;
						const open = expanded?.id === id ? expanded.kind : null;
						const waiting = waitingFor === id;
						const failed = waiting && loginError != null;
						// while one row is pending, only that row stays clickable: its button closes the step or reopens the login
						const locked = busy && open == null && !waiting;
						const onRowButton = open != null ? () => setExpanded(null) : waiting ? () => void startLogin(id) : null;
						const sub = saved ? t("settings.services.rowSaved") : unavailable ? t("settings.services.rowUnavailable") : t("settings.services.rowNotConnected");
						return (
							<div key={id} className={cn("rounded-lg", (open != null || waiting) && "bg-muted/50", failed && "bg-destructive/10")}>
								<div className='grid grid-cols-[1rem_1fr_auto] items-center gap-3 px-2 py-2'>
									<ServiceLogo service={id} />
									<div className='min-w-0'>
										<p className='flex items-center gap-2 truncate font-medium'>
											{serviceLabel(id)}
											{beta ? (
												<Badge variant='outline' size='sm'>
													{t("onboarding.beta")}
												</Badge>
											) : null}
										</p>
										<p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
											<span className={cn("size-1.5 rounded-full", saved ? "bg-muted-foreground" : "ring-1 ring-muted-foreground ring-inset")} />
											{sub}
											{id === "anilist" && !connected && !saved && open == null ? (
												<Button type='button' variant='link' size='xs' className='h-auto px-1 text-xs' disabled={busy} onClick={() => setExpanded({ id, kind: "token" })}>
													{t("onboarding.pasteTokenLink")}
												</Button>
											) : null}
										</p>
									</div>
									{saved ? (
										<Button type='button' variant='outline' className='min-w-24' disabled={locked} onClick={onRowButton ?? (() => setExpanded({ id, kind: "switch" }))}>
											<ArrowLeftRightIcon />
											{t("settings.services.switch")}
										</Button>
									) : (
										<Button type='button' variant='outline' className='min-w-24' disabled={unavailable || locked} onClick={onRowButton ?? (() => connect(id))}>
											<PlusIcon />
											{t("settings.services.connect")}
										</Button>
									)}
								</div>
								{open === "switch" ? (
									<RowStep>
										<p>{t("settings.services.switchStoredDescription", { service: serviceLabel(id), current: serviceLabel(service) })}</p>
										<div className='mt-3 flex justify-end gap-2'>
											<Button type='button' variant='ghost' disabled={switchToStored.isPending} onClick={() => setExpanded(null)}>
												{t("common.cancel")}
											</Button>
											<Button
												type='button'
												loading={switchToStored.isPending}
												onClick={() => {
													void switchToStored.mutateAsync(id).then((result) => {
														// the saved login went bad in between: sign in as before
														if (result !== "login") {
															return;
														}
														if (id === "kitsu") {
															setExpanded({ id, kind: "kitsu" });
														} else {
															setExpanded(null);
															void startLogin(id);
														}
													});
												}}>
												{t("settings.services.switchStoredConfirm")}
											</Button>
										</div>
										{switchToStored.error ? <p className='mt-2 text-destructive'>{switchToStored.error.message}</p> : null}
									</RowStep>
								) : null}
								{open === "kitsu" ? (
									<RowStep>
										<div className='max-w-sm'>
											<KitsuSignInForm
												confirmLabel={connected ? t("settings.services.kitsuSignInSwitch") : t("settings.services.kitsuSignIn")}
												onCancel={() => setExpanded(null)}
												onDone={() => setExpanded(null)}
											/>
										</div>
									</RowStep>
								) : null}
								{open === "token" ? (
									<RowStep>
										<AnilistTokenForm rows={4} buttonEnd className='max-w-md' onConnected={() => setExpanded(null)} />
									</RowStep>
								) : null}
								{waiting ? (
									failed ? (
										<RowStep tone='error'>
											<div className='flex items-center gap-2'>
												<span className='min-w-0 flex-1'>{loginError}</span>
												<Button type='button' variant='ghost' size='sm' onClick={() => void startLogin(id)}>
													{t("settings.services.tryAgain")}
												</Button>
												<Button type='button' variant='ghost' size='sm' onClick={() => setWaitingFor(null)}>
													{t("common.cancel")}
												</Button>
											</div>
										</RowStep>
									) : (
										<RowStep>
											<div className='flex items-center gap-2'>
												<Spinner size='sm' />
												<span className='min-w-0 flex-1'>{t("settings.services.waitingForLogin", { service: serviceLabel(id) })}</span>
												<Button type='button' variant='ghost' size='sm' onClick={() => void startLogin(id)}>
													{t("settings.services.reopenBrowser")}
												</Button>
												<Button type='button' variant='ghost' size='sm' onClick={() => setWaitingFor(null)}>
													{t("common.cancel")}
												</Button>
											</div>
										</RowStep>
									)
								) : null}
							</div>
						);
					})}
					{loginError && waitingFor == null ? <p className='px-2 text-sm text-destructive'>{loginError}</p> : null}
				</CardContent>
			</Card>
			{connected ? <ServicePrefsCard service={service} scoreLabel={scoreFormatLabel(format)} /> : null}
		</>
	);
}

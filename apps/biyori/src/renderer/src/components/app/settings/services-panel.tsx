import { t, useTranslation } from "@biyori/translations/react";
import { ArrowLeftRightIcon, ExternalLinkIcon, PlusIcon } from "lucide-react";
import { useState } from "react";
import AnilistIcon from "@/assets/anilist.svg?react";
import KitsuIcon from "@/assets/kitsu.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { type AnilistScoreFormat, parseScoreFormat } from "@/lib/anilist-score";
import { profileInitials } from "@/lib/profile-initials";
import { AniListAccountCard } from "@/mainview/components/app/onboarding/anilist-account-card";
import { KitsuSignInDialog, KitsuSignInForm } from "@/mainview/components/app/settings/kitsu-sign-in-dialog";
import { ServicePrefsCard } from "@/mainview/components/app/settings/service-prefs-card";
import { AccountAvatar, type AccountService, openServiceProfile, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Card, CardContent } from "@/mainview/components/ui/card";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

function ServiceLogo({ service }: { service: AccountService }) {
	const Logo = service === "myanimelist" ? MyAnimeListIcon : service === "kitsu" ? KitsuIcon : AnilistIcon;
	return <Logo className='size-4 shrink-0' aria-hidden />;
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

export function ServicesPanel() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	// one row at a time opens its inline step: confirm a saved-login switch, or the Kitsu sign-in form
	const [expanded, setExpanded] = useState<{ id: AccountService; kind: "switch" | "kitsu" } | null>(null);
	const [waitingFor, setWaitingFor] = useState<AccountService | null>(null);
	const [kitsuOpen, setKitsuOpen] = useState(false);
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
	const service = status?.service ?? "anilist";
	const username = status?.username?.trim() ?? "";
	const format = parseScoreFormat(status?.scoreFormat);

	async function startLogin(target: AccountService): Promise<void> {
		setWaitingFor(target);
		if (target === "myanimelist") {
			await connectMal.mutateAsync();
		} else {
			await authorizeAnilist.mutateAsync();
		}
	}

	const loginNote = waitingFor ? <p className='text-sm text-muted-foreground'>{t("settings.services.waitingForLogin", { service: serviceLabel(waitingFor) })}</p> : null;
	const loginError = status?.loginError ? <p className='text-sm text-destructive'>{status.loginError}</p> : null;

	if (!status?.connected) {
		return (
			<>
				<AniListAccountCard />
				{status?.malAvailable ? (
					<Card>
						<CardContent className='flex flex-col items-start gap-3'>
							<Button
								type='button'
								variant='outline'
								disabled={connectMal.isPending}
								onClick={() => {
									void startLogin("myanimelist");
								}}>
								{t("settings.services.connectService", { service: serviceLabel("myanimelist") })}
								<Badge variant='outline' size='sm' className='ml-auto'>
									{t("onboarding.beta")}
								</Badge>
							</Button>
							{loginNote}
							{loginError}
						</CardContent>
					</Card>
				) : null}
				<Card>
					<CardContent className='flex flex-col items-start gap-3'>
						<Button type='button' variant='outline' onClick={() => setKitsuOpen(true)}>
							{t("settings.services.connectService", { service: serviceLabel("kitsu") })}
							<Badge variant='outline' size='sm' className='ml-auto'>
								{t("onboarding.beta")}
							</Badge>
						</Button>
					</CardContent>
				</Card>
				<KitsuSignInDialog open={kitsuOpen} onOpenChange={setKitsuOpen} title={t("settings.services.kitsuSignInTitle")} confirmLabel={t("settings.services.kitsuSignIn")} />
			</>
		);
	}

	return (
		<>
			<Card>
				<CardContent className='flex flex-col gap-1'>
					{LIST_SERVICES.map(({ id, beta }) => {
						const active = id === service;
						const saved = !active && storedLogins.includes(id);
						const unavailable = id === "myanimelist" && !status.malAvailable;
						const open = expanded?.id === id ? expanded.kind : null;
						const sub = active
							? t("settings.services.rowActive", { name: username || serviceLabel(id) })
							: saved
								? t("settings.services.rowSaved")
								: unavailable
									? t("settings.services.rowUnavailable")
									: t("settings.services.rowNotConnected");
						return (
							<div key={id} className={cn("rounded-lg", active && "bg-muted/50")}>
								<div className='flex flex-wrap items-center gap-3 px-2 py-2'>
									<ServiceLogo service={id} />
									<div className='min-w-0 flex-1'>
										<p className='flex items-center gap-2 truncate font-medium'>
											{serviceLabel(id)}
											{beta ? (
												<Badge variant='outline' size='sm'>
													{t("onboarding.beta")}
												</Badge>
											) : null}
										</p>
										<p className='flex items-center gap-1.5 text-xs text-muted-foreground'>
											{active ? <span className='size-1.5 rounded-full bg-emerald-500' /> : null}
											{sub}
										</p>
									</div>
									{active ? (
										<>
											<AccountAvatar initials={profileInitials(username)} avatarUrl={status.avatarUrl?.trim() || null} className='size-8 shrink-0' />
											{username ? (
												<Button type='button' variant='ghost' onClick={() => openServiceProfile(id, username, status.id)}>
													<ExternalLinkIcon />
													{t("settings.services.viewProfile", { service: serviceLabel(id) })}
												</Button>
											) : null}
											<Button type='button' variant='outline' disabled={disconnect.isPending} onClick={() => void disconnect.mutateAsync()}>
												{t("onboarding.disconnect")}
											</Button>
										</>
									) : saved ? (
										<Button type='button' variant='outline' disabled={waitingFor != null || open != null} onClick={() => setExpanded({ id, kind: "switch" })}>
											<ArrowLeftRightIcon />
											{t("settings.services.switch")}
										</Button>
									) : (
										<Button
											type='button'
											variant='outline'
											disabled={unavailable || waitingFor != null || open != null}
											onClick={() => {
												if (id === "kitsu") {
													setExpanded({ id, kind: "kitsu" });
												} else {
													void startLogin(id);
												}
											}}>
											<PlusIcon />
											{t("settings.services.connect")}
										</Button>
									)}
								</div>
								{open === "switch" ? (
									<div className='mb-2 ml-9 mr-2 flex flex-col gap-3 rounded-lg border bg-background p-3 text-sm text-muted-foreground'>
										<p>{t("settings.services.switchStoredDescription", { service: serviceLabel(id), current: serviceLabel(service) })}</p>
										<div className='flex justify-end gap-2'>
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
									</div>
								) : null}
								{open === "kitsu" ? (
									<div className='mb-2 ml-9 mr-2 rounded-lg border bg-background p-3'>
										<KitsuSignInForm confirmLabel={t("settings.services.kitsuSignInSwitch")} onCancel={() => setExpanded(null)} onDone={() => setExpanded(null)} />
									</div>
								) : null}
							</div>
						);
					})}
					{loginNote}
					{loginError}
					{disconnect.error ? <p className='text-sm text-destructive'>{disconnect.error.message}</p> : null}
					{switchToStored.error ? <p className='text-sm text-destructive'>{switchToStored.error.message}</p> : null}
				</CardContent>
			</Card>
			<ServicePrefsCard service={service} scoreLabel={scoreFormatLabel(format)} />
		</>
	);
}

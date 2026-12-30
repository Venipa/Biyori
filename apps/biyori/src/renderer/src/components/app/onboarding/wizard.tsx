import { t, useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon, FolderIcon, FolderPlusIcon, Trash2Icon } from "lucide-react";
import { useId, useRef, useState } from "react";
import AnilistIcon from "@/assets/anilist.svg?react";
import KitsuIcon from "@/assets/kitsu.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { folderDisplayName } from "@/lib/folder-path";
import { titleLanguageSchema } from "@/lib/schemas/app-settings";
import { AnilistTokenForm } from "@/mainview/components/app/onboarding/anilist-token-form";
import { KitsuSignInDialog } from "@/mainview/components/app/settings/kitsu-sign-in-dialog";
import { SettingsToggleGroup } from "@/mainview/components/app/settings/settings-toggle-group";
import { serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import Logo from "@/mainview/components/app/shell/logo";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/mainview/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/mainview/components/ui/field";
import { Progress, ProgressLabel, ProgressValue } from "@/mainview/components/ui/progress";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { useDisconnect } from "@/mainview/lib/hooks/use-disconnect";
import { useTheme } from "@/mainview/lib/hooks/use-theme";
import { useAddLibraryFolder } from "@/mainview/lib/library-folder";
import { THEME_MODES, type ThemeMode } from "@/mainview/lib/theme";
import { trpc } from "@/mainview/trpc";

const STEP_COUNT = 5;

function themeOptions() {
	return THEME_MODES.map((value) => ({
		value,
		label: value === "system" ? t("onboarding.system") : value === "light" ? t("onboarding.light") : t("onboarding.dark"),
	}));
}

function titleLanguageOptions() {
	return titleLanguageSchema.options.map((value) => ({
		value,
		label: value === "Romaji" ? t("onboarding.romaji") : value === "English" ? t("onboarding.english") : t("onboarding.native"),
	}));
}

function crashReportOptions() {
	return [
		{ value: "send" as const, label: t("onboarding.sendReports") },
		{ value: "dont" as const, label: t("onboarding.dontSend") },
	];
}

type TitleLanguage = (typeof titleLanguageSchema.options)[number];

export function OnboardingWizard() {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const [step, setStep] = useState(0);
	const settingsQuery = trpc.settings.get.useQuery();
	const statusQuery = trpc.account.status.useQuery();
	const utils = trpc.useUtils();
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const connected = Boolean(statusQuery.data?.connected);
	const wasConnected = useRef(false);
	const settings = settingsQuery.data;
	const [theme, setTheme] = useTheme();
	const [language, setLanguage] = useState<TitleLanguage | null>(null);
	const [recognition, setRecognition] = useState<boolean | null>(null);
	const [players, setPlayers] = useState<boolean | null>(null);
	const [confirm, setConfirm] = useState<boolean | null>(null);
	const [crashReports, setCrashReports] = useState<boolean | null>(null);
	const progress = ((step + 1) / STEP_COUNT) * 100;

	if (!settings) {
		return null;
	}

	if (statusQuery.isFetched) {
		if (step === 0 && connected && !wasConnected.current) {
			wasConnected.current = true;
			setStep(1);
		} else if (!connected) {
			wasConnected.current = false;
		}
	}

	const titleLanguage = language ?? settings.titleLanguage;
	const enableRecognition = recognition ?? settings.enableRecognition;
	const enableMediaPlayerDetection = players ?? settings.enableMediaPlayerDetection;
	const askToConfirmUpdate = confirm ?? settings.askToConfirmUpdate;
	const sendCrashReports = crashReports ?? settings.sendCrashReports;

	async function goPrefsNext(): Promise<void> {
		await setSettings.mutateAsync({
			titleLanguage,
			enableRecognition,
			enableMediaPlayerDetection,
			askToConfirmUpdate,
		});
		setStep(3);
	}

	async function goCrashReportsNext(): Promise<void> {
		await setSettings.mutateAsync({ sendCrashReports });
		setStep(4);
	}

	async function finish(): Promise<void> {
		await setSettings.mutateAsync({ onboardingComplete: true });
		await navigate({ to: "/app/anime-list" });
	}

	return (
		<div className='flex min-h-0 flex-1 flex-col bg-background'>
			{step === 0 ? null : (
				<header className='border-b'>
					<div className='@container mx-auto flex w-full max-w-xl flex-col gap-2 px-6 py-4'>
						<div className='flex items-center gap-2'>
							<Logo className='size-6' />
							<h1 className='text-base font-medium'>{t("onboarding.getStarted")}</h1>
						</div>
						<p className='text-sm text-muted-foreground'>{t("onboarding.intro")}</p>
						<Progress value={progress}>
							<div className='flex w-full items-center'>
								<ProgressLabel>{t("onboarding.step", { current: step + 1, total: STEP_COUNT })}</ProgressLabel>
								<ProgressValue />
							</div>
						</Progress>
					</div>
				</header>
			)}
			<ScrollArea gutter={false} className='min-h-0 flex-1'>
				<div className='flex min-h-full flex-col'>
					{step === 0 ? (
						<OnboardingConnectStep onNext={() => setStep(1)} />
					) : (
						<div className='@container mx-auto flex w-full max-w-xl flex-col gap-6 px-6 py-6'>
							{step === 1 ? <OnboardingLibraryStep /> : null}
							{step === 2 ? (
								<OnboardingPrefsStep
									theme={theme}
									onThemeChange={setTheme}
									titleLanguage={titleLanguage}
									onTitleLanguageChange={setLanguage}
									enableRecognition={enableRecognition}
									onEnableRecognitionChange={setRecognition}
									enableMediaPlayerDetection={enableMediaPlayerDetection}
									onEnableMediaPlayerDetectionChange={setPlayers}
									askToConfirmUpdate={askToConfirmUpdate}
									onAskToConfirmUpdateChange={setConfirm}
								/>
							) : null}
							{step === 3 ? <OnboardingCrashReportsStep sendCrashReports={sendCrashReports} onSendCrashReportsChange={setCrashReports} /> : null}
							{step === 4 ? <OnboardingDoneStep username={statusQuery.data?.username ?? ""} folderCount={settings.libraryFolders.length} /> : null}
						</div>
					)}
				</div>
			</ScrollArea>
			{step === 0 ? null : (
				<footer className='border-t'>
					<div className='mx-auto flex w-full max-w-xl items-center justify-between gap-2 px-6 py-3'>
						<Button type='button' variant='ghost' disabled={setSettings.isPending} onClick={() => setStep(step - 1)}>
							<ChevronLeftIcon data-icon='inline-start' />
							{t("common.back")}
						</Button>
						<div className='flex items-center gap-2'>
							{step === 1 ? (
								<Button type='button' variant='ghost' onClick={() => setStep(2)}>
									{t("onboarding.skip")}
								</Button>
							) : null}
							{step === 4 ? (
								<Button type='button' disabled={setSettings.isPending} onClick={() => void finish()}>
									{t("onboarding.openBiyori")}
								</Button>
							) : (
								<Button
									type='button'
									disabled={setSettings.isPending}
									onClick={() => {
										if (step === 2) {
											void goPrefsNext();
											return;
										}
										if (step === 3) {
											void goCrashReportsNext();
											return;
										}
										setStep(step + 1);
									}}>
									{t("onboarding.next")}
								</Button>
							)}
						</div>
					</div>
				</footer>
			)}
		</div>
	);
}

function OnboardingConnectStep({ onNext }: { onNext: () => void }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const [waitingForMal, setWaitingForMal] = useState(false);
	const [kitsuOpen, setKitsuOpen] = useState(false);
	// MAL login finishes in the browser via deep link; poll until it lands
	const statusQuery = trpc.account.status.useQuery(undefined, { refetchInterval: waitingForMal ? 2000 : false });
	const authorize = trpc.anilist.authorize.useMutation();
	const connectMal = trpc.account.connectMal.useMutation({
		onSuccess: () => {
			setWaitingForMal(true);
		},
	});
	const disconnect = useDisconnect(() => Promise.all([statusQuery.refetch(), utils.anilist.status.invalidate()]));
	const service = statusQuery.data?.service ?? "anilist";
	const connected = Boolean(statusQuery.data?.connected);
	const username = statusQuery.data?.username ?? "";
	const errorMessage = statusQuery.data?.loginError ?? authorize.error?.message ?? connectMal.error?.message ?? disconnect.error?.message ?? null;
	if (connected && waitingForMal) {
		setWaitingForMal(false);
	}

	return (
		<div className='flex min-h-0 flex-1 flex-col items-center justify-center gap-5 px-8 py-6'>
			<Logo className='size-14' />
			{connected ? (
				<p className='text-center text-sm'>{t("onboarding.connectedAs", { name: username || serviceLabel(service) })}</p>
			) : (
				<p className='text-center text-sm text-muted-foreground'>{t("onboarding.signIn")}</p>
			)}
			<div className='flex w-full max-w-xs flex-col gap-2'>
				{connected ? (
					<>
						{/* signing in moves on by itself; this is for coming back here */}
						<Button type='button' size='lg' className='w-full' disabled={disconnect.isPending} onClick={onNext}>
							{t("onboarding.next")}
						</Button>
						<Button
							type='button'
							variant='outline'
							size='lg'
							className='w-full justify-start'
							disabled={disconnect.isPending}
							onClick={() => {
								void disconnect.mutateAsync();
							}}>
							{service === "myanimelist" ? (
								<MyAnimeListIcon data-icon='inline-start' />
							) : service === "kitsu" ? (
								<KitsuIcon data-icon='inline-start' />
							) : (
								<AnilistIcon data-icon='inline-start' />
							)}
							{t("onboarding.disconnect")} {serviceLabel(service)}
						</Button>
					</>
				) : (
					<>
						<Button
							type='button'
							size='lg'
							className='w-full justify-start'
							disabled={authorize.isPending}
							onClick={() => {
								void authorize.mutateAsync();
							}}>
							<AnilistIcon data-icon='inline-start' />
							{t("onboarding.continueAnilist")}
						</Button>
						<Button
							type='button'
							variant='outline'
							size='lg'
							className='w-full justify-start'
							disabled={!statusQuery.data?.malAvailable || connectMal.isPending}
							onClick={() => {
								void connectMal.mutateAsync();
							}}>
							<MyAnimeListIcon data-icon='inline-start' />
							{t("onboarding.continueService", { service: serviceLabel("myanimelist") })}
							<Badge variant='outline' size='sm' className='ml-auto'>
								{t("onboarding.beta")}
							</Badge>
						</Button>
					</>
				)}
				{connected ? null : (
					<Button type='button' variant='outline' size='lg' className='w-full justify-start' onClick={() => setKitsuOpen(true)}>
						<KitsuIcon data-icon='inline-start' />
						{t("onboarding.continueService", { service: serviceLabel("kitsu") })}
						<Badge variant='outline' size='sm' className='ml-auto'>
							{t("onboarding.beta")}
						</Badge>
					</Button>
				)}
			</div>
			{waitingForMal && !connected ? (
				<p className='max-w-xs text-center text-sm text-muted-foreground'>{t("settings.services.waitingForLogin", { service: serviceLabel("myanimelist") })}</p>
			) : null}
			{errorMessage ? <p className='max-w-xs text-center text-sm text-destructive'>{errorMessage}</p> : null}
			{connected ? null : <OnboardingPasteToken />}
			<KitsuSignInDialog open={kitsuOpen} onOpenChange={setKitsuOpen} title={t("settings.services.kitsuSignInTitle")} confirmLabel={t("settings.services.kitsuSignIn")} />
		</div>
	);
}

function OnboardingPasteToken() {
	const { t } = useTranslation();
	return (
		<details className='w-full max-w-xs'>
			<summary className='text-center text-xs text-muted-foreground'>{t("onboarding.pasteToken")}</summary>
			<AnilistTokenForm rows={3} className='mt-3' hint={<FieldDescription>{t("onboarding.tokenHint")}</FieldDescription>} />
		</details>
	);
}

function OnboardingLibraryStep() {
	const { t } = useTranslation();
	const settingsQuery = trpc.settings.get.useQuery();
	const utils = trpc.useUtils();
	const addFolder = useAddLibraryFolder();
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const folders = settingsQuery.data?.libraryFolders ?? [];

	return (
		<FieldGroup>
			<p className='text-sm text-muted-foreground'>{t("onboarding.libraryHint")}</p>
			{folders.length === 0 ? (
				<Empty className='min-h-32 border border-dashed'>
					<EmptyHeader>
						<EmptyMedia variant='icon'>
							<FolderIcon />
						</EmptyMedia>
						<EmptyTitle>{t("library.noFolders")}</EmptyTitle>
						<EmptyDescription>{t("library.addFolderHint")}</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<ul className='flex flex-col gap-2'>
					{folders.map((folder) => (
						<li key={folder.path} className='flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2'>
							<FolderIcon />
							<div className='min-w-0 flex-1'>
								<p className='truncate font-medium'>{folderDisplayName(folder.path)}</p>
								<p className='truncate text-sm text-muted-foreground'>{folder.path}</p>
							</div>
							<Button
								type='button'
								variant='ghost'
								size='icon-xs'
								aria-label={t("onboarding.removeFolder", { name: folderDisplayName(folder.path) })}
								disabled={setSettings.isPending}
								onClick={() => {
									void setSettings.mutateAsync({
										libraryFolders: folders.filter((item) => item.path !== folder.path),
									});
								}}>
								<Trash2Icon />
							</Button>
						</li>
					))}
				</ul>
			)}
			<Button
				type='button'
				variant='outline'
				disabled={addFolder.isPending}
				onClick={() => {
					void addFolder.addFromPicker();
				}}>
				<FolderPlusIcon data-icon='inline-start' />
				{t("onboarding.addLibraryFolder")}
			</Button>
		</FieldGroup>
	);
}

function OnboardingPrefsStep({
	theme,
	onThemeChange,
	titleLanguage,
	onTitleLanguageChange,
	enableRecognition,
	onEnableRecognitionChange,
	enableMediaPlayerDetection,
	onEnableMediaPlayerDetectionChange,
	askToConfirmUpdate,
	onAskToConfirmUpdateChange,
}: {
	theme: ThemeMode;
	onThemeChange: (next: ThemeMode) => void;
	titleLanguage: TitleLanguage;
	onTitleLanguageChange: (next: TitleLanguage) => void;
	enableRecognition: boolean;
	onEnableRecognitionChange: (next: boolean) => void;
	enableMediaPlayerDetection: boolean;
	onEnableMediaPlayerDetectionChange: (next: boolean) => void;
	askToConfirmUpdate: boolean;
	onAskToConfirmUpdateChange: (next: boolean) => void;
}) {
	const themeId = useId();
	const languageId = useId();
	const recognitionId = useId();
	const playersId = useId();
	const confirmId = useId();
	const { t } = useTranslation();

	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={themeId}>{t("onboarding.theme")}</FieldLabel>
				<SettingsToggleGroup id={themeId} value={theme} onValueChange={(value) => onThemeChange(value as ThemeMode)} options={themeOptions()} />
			</Field>
			<Field>
				<FieldLabel htmlFor={languageId}>{t("onboarding.titleLanguage")}</FieldLabel>
				<SettingsToggleGroup id={languageId} value={titleLanguage} onValueChange={(value) => onTitleLanguageChange(value as TitleLanguage)} options={titleLanguageOptions()} />
			</Field>
			<PrefCheckbox id={recognitionId} label={t("onboarding.enableRecognition")} checked={enableRecognition} onCheckedChange={onEnableRecognitionChange} />
			<PrefCheckbox id={playersId} label={t("onboarding.detectPlayers")} checked={enableMediaPlayerDetection} onCheckedChange={onEnableMediaPlayerDetectionChange} />
			<PrefCheckbox id={confirmId} label={t("onboarding.askBeforeUpdate")} checked={askToConfirmUpdate} onCheckedChange={onAskToConfirmUpdateChange} />
		</FieldGroup>
	);
}

function OnboardingCrashReportsStep({ sendCrashReports, onSendCrashReportsChange }: { sendCrashReports: boolean; onSendCrashReportsChange: (next: boolean) => void }) {
	const crashReportsId = useId();
	const { t } = useTranslation();
	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={crashReportsId}>{t("onboarding.crashTitle")}</FieldLabel>
				<FieldDescription>{t("onboarding.crashHelp")}</FieldDescription>
				<SettingsToggleGroup
					id={crashReportsId}
					value={sendCrashReports ? "send" : "dont"}
					onValueChange={(value) => onSendCrashReportsChange(value === "send")}
					options={crashReportOptions()}
				/>
			</Field>
		</FieldGroup>
	);
}

function OnboardingDoneStep({ username, folderCount }: { username: string; folderCount: number }) {
	const { t } = useTranslation();
	const name = username || t("anime.anilist");
	const folders = folderCount > 0 ? t("onboarding.foldersAdded", { count: folderCount }) : t("onboarding.noFoldersYet");
	return (
		<FieldGroup>
			<p className='text-sm'>
				{t("onboarding.connectedAs", { name })}. {folders}
			</p>
			<p className='text-sm text-muted-foreground'>{t("onboarding.changeLater")}</p>
		</FieldGroup>
	);
}

function PrefCheckbox({ id, label, checked, onCheckedChange }: { id: string; label: string; checked: boolean; onCheckedChange: (next: boolean) => void }) {
	return (
		<Field orientation='horizontal'>
			<Checkbox
				id={id}
				checked={checked}
				onCheckedChange={(value) => {
					onCheckedChange(value === true);
				}}
			/>
			<FieldLabel htmlFor={id} className='font-normal'>
				{label}
			</FieldLabel>
		</Field>
	);
}

import { t, useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import type { inferRouterOutputs } from "@trpc/server";
import { InfoIcon, UnplugIcon } from "lucide-react";
import { useId, useState } from "react";
import { cleanProcessName, cleanSiteAddress, MEDIA_PLAYERS, patternParts, processOwner, STREAMING_PROVIDERS } from "@/lib/recognition-catalog";
import { Alert, AlertDescription } from "@/mainview/components/ui/alert";
import { isMac } from "@/mainview/lib/platform";
import type { AppRouter } from "@/shared/app-router";

function playerLabel(id: string): string {
	switch (id) {
		case "gom":
			return t("recognition.players.gom");
		case "kmplayer":
			return t("recognition.players.kmplayer");
		case "mpc-be":
			return t("recognition.players.mpcBe");
		case "mpc-hc":
			return t("recognition.players.mpcHc");
		case "mpc-qt":
			return t("recognition.players.mpcQt");
		case "mpcstar":
			return t("recognition.players.mpcstar");
		case "mpdn":
			return t("recognition.players.mpdn");
		case "mpv":
			return t("recognition.players.mpv");
		case "mpvnet":
			return t("recognition.players.mpvnet");
		case "mv2player":
			return t("recognition.players.mv2player");
		case "potplayer":
			return t("recognition.players.potplayer");
		case "smplayer":
			return t("recognition.players.smplayer");
		case "splash":
			return t("recognition.players.splash");
		case "splayer":
			return t("recognition.players.splayer");
		case "umplayer":
			return t("recognition.players.umplayer");
		case "vlc":
			return t("recognition.players.vlc");
		case "webtorrent":
			return t("recognition.players.webtorrent");
		case "winamp":
			return t("recognition.players.winamp");
		case "wmplayer":
			return t("recognition.players.wmplayer");
		case "zoomplayer":
			return t("recognition.players.zoomplayer");
		default:
			return id;
	}
}

function providerLabel(id: string): string {
	switch (id) {
		case "adn":
			return t("recognition.providers.adn");
		case "ann":
			return t("recognition.providers.ann");
		case "bilibili":
			return t("recognition.providers.bilibili");
		case "crunchyroll":
			return t("recognition.providers.crunchyroll");
		case "hidive":
			return t("recognition.providers.hidive");
		case "jellyfin":
			return t("recognition.providers.jellyfin");
		case "plex":
			return t("recognition.providers.plex");
		case "roku":
			return t("recognition.providers.roku");
		case "tubi":
			return t("recognition.providers.tubi");
		case "veoh":
			return t("recognition.providers.veoh");
		case "viz":
			return t("recognition.providers.viz");
		case "youtube":
			return t("recognition.providers.youtube");
		case "netflix":
			return t("recognition.providers.netflix");
		default:
			return id;
	}
}

import { clock, PlaybackBar } from "@/mainview/components/app/now-playing/playback-bar";
import { SettingsCheckbox } from "@/mainview/components/app/settings/settings-checkbox";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsPageNav } from "@/mainview/components/app/settings/settings-page-nav";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { Chips, CustomEntryPane, type EntryDraft, ExperimentalBadge, SourceListDetail } from "@/mainview/components/app/settings/source-list-detail";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/mainview/components/ui/radio-group";
import { Textarea } from "@/mainview/components/ui/textarea";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { pickFilePath } from "@/mainview/lib/library-folder";
import { trpc } from "@/mainview/trpc";

/** Keeps the options' own order, so unchecking and checking again gives back the same list (and no false unsaved change). */
function toggleId(options: readonly { id: string }[], ids: string[], id: string, checked: boolean): string[] {
	return options.filter((option) => (option.id === id ? checked : ids.includes(option.id))).map((option) => option.id);
}

export function RecognitionGeneralPanel() {
	const ignoreId = useId();
	const rangeId = useId();
	const delayId = useId();
	const ruleId = useId();
	const percentRuleId = useId();
	const timeRuleId = useId();
	const enableId = useId();
	const confirmId = useId();
	const ignoredId = useId();
	const waitId = useId();
	const focusId = useId();
	const notifyOkId = useId();
	const gotoOkId = useId();
	const notifyBadId = useId();
	const gotoBadId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();

	return (
		<SettingsPageNav>
			<SettingsSectionCard id='enable' title={t("settings.recognition.title")} description={t("settings.recognition.description")}>
				<SettingsCheckbox name='enableRecognition' id={enableId} label={t("settings.recognition.enable")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='validation' title={t("settings.recognition.validationTitle")}>
				<SettingsCheckbox name='ignoreOutsideLibrary' id={ignoreId} label={t("settings.recognition.ignoreOutside")} />
				<SettingsCheckbox name='ignoreOutOfRangeEpisode' id={rangeId} label={t("settings.recognition.ignoreRange")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='recognized' title={t("settings.recognition.recognizedTitle")}>
				<SettingsCheckbox name='notifyOnRecognized' id={notifyOkId} label={t("settings.recognition.notify")} />
				<SettingsCheckbox name='goToNowPlayingOnRecognized' id={gotoOkId} label={t("settings.recognition.goToNowPlaying")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='unrecognized' title={t("settings.recognition.unrecognizedTitle")}>
				<SettingsCheckbox name='notifyOnUnrecognized' id={notifyBadId} label={t("settings.recognition.notify")} />
				<SettingsCheckbox name='goToNowPlayingOnUnrecognized' id={gotoBadId} label={t("settings.recognition.goToNowPlaying")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='updates' title={t("settings.recognition.updatesTitle")} description={t("settings.recognition.updatesDescription")}>
				<form.Field name='updateRule'>
					{(field) => (
						<Field>
							<FieldLabel id={ruleId}>{t("settings.recognition.updateWhen")}</FieldLabel>
							<RadioGroup aria-labelledby={ruleId} value={field.state.value ?? "time"} onValueChange={(value) => field.handleChange(value === "percent" ? "percent" : "time")}>
								<Field orientation='horizontal'>
									<RadioGroupItem id={percentRuleId} value='percent' />
									<div className='flex items-center gap-2'>
										<FieldLabel htmlFor={percentRuleId} className='font-normal'>
											{t("settings.recognition.updateByPercent")}
										</FieldLabel>
										<form.Field name='updatePercent'>
											{(percentField) => (
												<Input aria-label={t("settings.recognition.percentLabel")} type='number' min={1} max={99} className='w-20' {...numberInputProps(percentField)} />
											)}
										</form.Field>
										<span className='text-sm text-muted-foreground'>{t("settings.recognition.percentDone")}</span>
									</div>
								</Field>
								<Field orientation='horizontal'>
									<RadioGroupItem id={timeRuleId} value='time' />
									<FieldLabel htmlFor={timeRuleId} className='font-normal'>
										{t("settings.recognition.updateByTime")}
									</FieldLabel>
								</Field>
							</RadioGroup>
							<SettingsFieldError name='updatePercent' />
						</Field>
					)}
				</form.Field>
				<Field>
					<FieldLabel htmlFor={delayId}>{t("settings.recognition.delay")}</FieldLabel>
					<div className='flex items-center gap-2'>
						<form.Field name='recognitionDelaySeconds'>{(field) => <Input id={delayId} type='number' className='w-20' {...numberInputProps(field)} />}</form.Field>
					</div>
					<FieldDescription>{t("settings.recognition.delayFallback")}</FieldDescription>
					<SettingsFieldError name='recognitionDelaySeconds' />
				</Field>
				<SettingsCheckbox name='playerMustBeInFocus' id={focusId} label={t("settings.recognition.mustFocus")} />
				<SettingsCheckbox name='waitUntilPlayerExits' id={waitId} label={t("settings.recognition.waitExit")} />
				<SettingsCheckbox name='askToConfirmUpdate' id={confirmId} label={t("settings.recognition.confirm")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='ignored' title={t("settings.recognition.ignoredTitle")} description={t("settings.recognition.ignoredDescription")}>
				<Field>
					<FieldLabel htmlFor={ignoredId} className='sr-only'>
						{t("settings.recognition.ignoredLabel")}
					</FieldLabel>
					<form.Field name='ignoredStrings'>{(field) => <Textarea id={ignoredId} className='min-h-20 font-mono text-xs' {...textInputProps(field)} />}</form.Field>
					<SettingsFieldError name='ignoredStrings' />
				</Field>
			</SettingsSectionCard>
		</SettingsPageNav>
	);
}

export function RecognitionSourcesPanel() {
	return (
		<SettingsPageNav>
			<MediaPlayersFields />
			<StreamingFields />
		</SettingsPageNav>
	);
}

/** The detail panes open on an entry worth seeing: mpv has a connection, Crunchyroll is the most used site. */
const DEFAULT_PLAYER = "mpv";
const DEFAULT_SITE = "crunchyroll";
const NEW_ENTRY = "new";
const MAX_CUSTOM_ENTRIES = 50;

function MediaPlayersFields() {
	const playersEnableId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const playersEnabled = useStore(form.store, (state) => state.values.enableMediaPlayerDetection) === true;
	const customPlayers = useStore(form.store, (state) => state.values.customMediaPlayers) ?? [];
	const addresses = useStore(form.store, (state) => state.values.playerConnectionAddresses) ?? {};
	// which players have a connection is fixed, so the groups never jump while the live status loads
	const connectionPlayers = trpc.media.connectionPlayers.useQuery(undefined, { staleTime: Number.POSITIVE_INFINITY });
	// polled only while this page is open; the form's addresses let an unsaved path be tried
	const connections = trpc.media.playerConnections.useQuery({ addresses }, { refetchInterval: 2000 });
	const [shown, setShown] = useState(DEFAULT_PLAYER);
	// bumping it remounts the edit form, so Cancel brings back the saved values
	const [resetKey, setResetKey] = useState(0);
	const connected = new Set((connectionPlayers.data ?? []).flatMap((item) => item.processes));
	return (
		<SettingsSectionCard id='players' title={t("settings.recognition.playersTitle")} description={t("settings.recognition.playersDescription")}>
			<SettingsCheckbox name='enableMediaPlayerDetection' id={playersEnableId} label={t("settings.recognition.enablePlayers")} />
			<form.Field name='enabledMediaPlayers'>
				{(field) => {
					const selected = field.state.value ?? [];
					const selectedSet = new Set(selected);
					const options = [...MEDIA_PLAYERS, ...customPlayers];
					const connectionOf = (id: string) => connections.data?.find((item) => item.processes.includes(id));
					const row = (id: string) => ({
						id,
						label: playerLabel(id),
						dot: connected.has(id) ? playersEnabled && selectedSet.has(id) && connectionOf(id)?.address != null : undefined,
					});
					const setCustom = (next: typeof customPlayers) => form.setFieldValue("customMediaPlayers", next);
					const check = (draft: EntryDraft, exceptId?: string): string | null => {
						if (!draft.value) {
							return t("settings.recognition.programRequired");
						}
						const others = customPlayers.filter((player) => player.id !== exceptId);
						const owner = processOwner(draft.value, others);
						if (owner) {
							return owner.builtin
								? t("settings.recognition.programSupported", {
										name:
											owner.builtin === "browser"
												? t("settings.recognition.streamingTitle")
												: MEDIA_PLAYERS.some((player) => player.id === owner.builtin)
													? playerLabel(owner.builtin)
													: providerLabel(owner.builtin),
									})
								: t("settings.recognition.programTaken", { name: owner.custom });
						}
						const names = [...MEDIA_PLAYERS.map((player) => playerLabel(player.id)), ...others.map((player) => player.name)];
						return names.some((name) => name.toLowerCase() === draft.name.toLowerCase()) ? t("settings.recognition.playerNameTaken") : null;
					};
					const custom = customPlayers.find((player) => player.id === shown);
					const paneCopy = {
						hint: t("settings.recognition.experimentalPlayerHint"),
						valueLabel: t("settings.recognition.programLabel"),
						valuePlaceholder: t("settings.recognition.playerProgram"),
						clean: cleanProcessName,
						choose: pickFilePath,
						note: (draft: EntryDraft) => (
							<div className='flex flex-col gap-1.5'>
								{t("settings.recognition.playerTitleRule")}
								<Chips values={[`Title - 08.mkv - ${draft.name || t("settings.recognition.entryName")}`]} />
							</div>
						),
					};
					return (
						<SourceListDetail
							groups={[
								{
									key: "connected",
									label: t("settings.recognition.groupConnected"),
									rows: MEDIA_PLAYERS.filter((player) => connected.has(player.id)).map((player) => row(player.id)),
								},
								{
									key: "title",
									label: t("settings.recognition.groupWindowTitle"),
									rows: MEDIA_PLAYERS.filter((player) => !connected.has(player.id)).map((player) => row(player.id)),
								},
								{
									key: "custom",
									custom: true,
									label: t("settings.recognition.yourPlayers"),
									badge: <ExperimentalBadge hint={t("settings.recognition.experimentalPlayerHint")} />,
									rows: customPlayers.map((player) => ({ id: player.id, label: player.name })),
								},
							]}
							selected={selectedSet}
							disabled={!playersEnabled}
							allOn={options.every((option) => selectedSet.has(option.id))}
							onAll={(on) => field.handleChange(on ? options.map((option) => option.id) : [])}
							onToggle={(id, on) => field.handleChange(toggleId(options, selected, id, on))}
							shown={shown}
							onShow={setShown}
							filterLabel={t("settings.recognition.filterPlayers")}
							addId={NEW_ENTRY}
							addLabel={t("settings.recognition.addPlayer")}
							canAdd={customPlayers.length < MAX_CUSTOM_ENTRIES}>
							{shown === NEW_ENTRY ? (
								<CustomEntryPane
									{...paneCopy}
									title={t("settings.recognition.addPlayer")}
									initial={{ name: "", value: "" }}
									submitLabel={t("settings.recognition.addPlayer")}
									check={(draft) => check(draft)}
									onSubmit={(draft) => {
										const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
										setCustom([...customPlayers, { id, name: draft.name, process: draft.value }]);
										field.handleChange([...selected, id]);
										setShown(id);
									}}
									onCancel={() => setShown(DEFAULT_PLAYER)}
								/>
							) : custom ? (
								<CustomEntryPane
									{...paneCopy}
									key={`${custom.id}-${resetKey}`}
									title={custom.name}
									initial={{ name: custom.name, value: custom.process }}
									submitLabel={t("common.save")}
									check={(draft) => check(draft, custom.id)}
									onSubmit={(draft) => setCustom(customPlayers.map((player) => (player.id === custom.id ? { ...player, name: draft.name, process: draft.value } : player)))}
									onCancel={() => setResetKey((key) => key + 1)}
									onRemove={() => {
										setCustom(customPlayers.filter((player) => player.id !== custom.id));
										field.handleChange(selected.filter((id) => id !== custom.id));
										setShown(DEFAULT_PLAYER);
									}}
								/>
							) : (
								<PlayerDetail id={shown} ticked={playersEnabled && selectedSet.has(shown)} connection={connectionOf(shown)} withConnection={[...connected]} addresses={addresses} />
							)}
						</SourceListDetail>
					);
				}}
			</form.Field>
		</SettingsSectionCard>
	);
}

/** Right pane: the shown player's connection (status and setup), or an empty state when it has none. */
function PlayerDetail({
	id,
	ticked,
	connection,
	withConnection,
	addresses,
}: {
	id: string;
	ticked: boolean;
	connection: PlayerConnectionStatus | undefined;
	withConnection: string[];
	addresses: Record<string, string>;
}) {
	const { t } = useTranslation();
	const name = playerLabel(id);
	if (!connection) {
		return (
			<div className='flex h-full min-h-80 flex-col items-center justify-center gap-2 p-6 text-center'>
				<span className='mb-1 grid size-10 place-items-center rounded-full bg-muted text-muted-foreground'>
					<UnplugIcon className='size-5' />
				</span>
				<p className='text-sm font-medium'>{t("settings.recognition.noIntegrationTitle", { name })}</p>
				<p className='max-w-72 text-xs text-muted-foreground'>{t("settings.recognition.noIntegrationBody", { name })}</p>
				{withConnection.length > 0 ? (
					<p className='max-w-72 text-xs text-muted-foreground'>{t("settings.recognition.noIntegrationOthers", { names: withConnection.map(playerLabel).join(", ") })}</p>
				) : null}
			</div>
		);
	}
	return (
		<div className='flex flex-col gap-3 p-4'>
			<div className='flex items-center gap-2'>
				<span className='text-sm font-medium'>{name}</span>
				<Badge variant='outline' size='sm' className='h-4 px-1.5 text-[0.625rem] font-normal text-muted-foreground'>
					{t("settings.recognition.connectionTag")}
				</Badge>
			</div>
			{ticked ? (
				<div className='flex min-w-0 items-center gap-2 text-xs text-muted-foreground'>
					<ConnectionStatus connection={connection} />
				</div>
			) : (
				<p className='text-xs text-muted-foreground'>{t("settings.recognition.connectionUnticked", { name })}</p>
			)}
			<ConnectionSetup connection={connection} addresses={addresses} />
		</div>
	);
}

function StreamingFields() {
	const streamEnableId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const streamingEnabled = useStore(form.store, (state) => state.values.enableStreamingDetection) === true;
	const customSites = useStore(form.store, (state) => state.values.customStreamingProviders) ?? [];
	const [shown, setShown] = useState(DEFAULT_SITE);
	const [resetKey, setResetKey] = useState(0);
	return (
		<SettingsSectionCard id='streaming' title={t("settings.recognition.streamingTitle")} description={t("settings.recognition.streamingDescription")}>
			<SettingsCheckbox name='enableStreamingDetection' id={streamEnableId} label={t("settings.recognition.enableStreaming")} />
			{isMac ? (
				<Alert>
					<InfoIcon />
					<AlertDescription>{t("settings.recognition.streamingMacPermission")}</AlertDescription>
				</Alert>
			) : null}
			<form.Field name='enabledStreamingProviders'>
				{(field) => {
					const selected = field.state.value ?? [];
					const selectedSet = new Set(selected);
					const options = [...STREAMING_PROVIDERS, ...customSites];
					const setCustom = (next: typeof customSites) => form.setFieldValue("customStreamingProviders", next);
					const check = (draft: EntryDraft, exceptId?: string): string | null => {
						const names = [
							...STREAMING_PROVIDERS.flatMap((provider) => [providerLabel(provider.id), provider.titlePattern]),
							...customSites.filter((site) => site.id !== exceptId).map((site) => site.name),
						];
						return names.some((name) => name.toLowerCase() === draft.name.toLowerCase()) ? t("settings.recognition.siteNameTaken") : null;
					};
					const custom = customSites.find((site) => site.id === shown);
					const provider = STREAMING_PROVIDERS.find((item) => item.id === shown);
					const paneCopy = {
						hint: t("settings.recognition.experimentalSiteHint"),
						valueLabel: t("settings.recognition.siteAddress"),
						valuePlaceholder: "animex.to/watch",
						valueHint: t("settings.recognition.siteMatchesTitle"),
						clean: cleanSiteAddress,
					};
					return (
						<SourceListDetail
							groups={[
								{ key: "sites", label: t("settings.recognition.groupSites"), rows: STREAMING_PROVIDERS.map((item) => ({ id: item.id, label: providerLabel(item.id) })) },
								{
									key: "custom",
									custom: true,
									label: t("settings.recognition.yourSites"),
									badge: <ExperimentalBadge hint={t("settings.recognition.experimentalSiteHint")} />,
									rows: customSites.map((site) => ({ id: site.id, label: site.name })),
								},
							]}
							selected={selectedSet}
							disabled={!streamingEnabled}
							allOn={options.every((option) => selectedSet.has(option.id))}
							onAll={(on) => field.handleChange(on ? options.map((option) => option.id) : [])}
							onToggle={(id, on) => field.handleChange(toggleId(options, selected, id, on))}
							shown={shown}
							onShow={setShown}
							filterLabel={t("settings.recognition.filterSites")}
							addId={NEW_ENTRY}
							addLabel={t("settings.recognition.addSite")}
							canAdd={customSites.length < MAX_CUSTOM_ENTRIES}>
							{shown === NEW_ENTRY ? (
								<CustomEntryPane
									{...paneCopy}
									title={t("settings.recognition.addSite")}
									initial={{ name: "", value: "" }}
									submitLabel={t("settings.recognition.addSite")}
									check={(draft) => check(draft)}
									onSubmit={(draft) => {
										const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
										setCustom([...customSites, { id, name: draft.name, address: draft.value }]);
										field.handleChange([...selected, id]);
										setShown(id);
									}}
									onCancel={() => setShown(DEFAULT_SITE)}
								/>
							) : custom ? (
								<CustomEntryPane
									{...paneCopy}
									key={`${custom.id}-${resetKey}`}
									title={custom.name}
									initial={{ name: custom.name, value: custom.address }}
									submitLabel={t("common.save")}
									check={(draft) => check(draft, custom.id)}
									onSubmit={(draft) => setCustom(customSites.map((site) => (site.id === custom.id ? { ...site, name: draft.name, address: draft.value } : site)))}
									onCancel={() => setResetKey((key) => key + 1)}
									onRemove={() => {
										setCustom(customSites.filter((site) => site.id !== custom.id));
										field.handleChange(selected.filter((id) => id !== custom.id));
										setShown(DEFAULT_SITE);
									}}
								/>
							) : provider ? (
								<SiteDetail provider={provider} />
							) : null}
						</SourceListDetail>
					);
				}}
			</form.Field>
		</SettingsSectionCard>
	);
}

/** Browsers Biyori reads tabs from; names are brands, so they are not translated. */
const BROWSER_NAMES = ["Chrome", "Edge", "Brave", "Firefox", "Zen", "Opera", "Helium"] as const;

/** A built-in site: what Biyori matches in the tab, its desktop app if any, and the browsers it reads. */
function SiteDetail({ provider }: { provider: (typeof STREAMING_PROVIDERS)[number] }) {
	const { t } = useTranslation();
	return (
		<div className='flex flex-col gap-3 p-4 text-xs'>
			<span className='text-sm font-medium'>{providerLabel(provider.id)}</span>
			<div className='flex flex-col gap-1.5'>
				<span className='font-medium'>{t("settings.recognition.siteTitleContains")}</span>
				<Chips values={[provider.titlePattern]} />
			</div>
			{provider.urlPattern ? (
				<div className='flex flex-col gap-1.5'>
					<span className='font-medium'>{t("settings.recognition.siteAddressContains")}</span>
					<Chips values={patternParts(provider.urlPattern)} />
				</div>
			) : null}
			{provider.processes?.length ? (
				<div className='flex flex-col gap-1.5'>
					<span className='font-medium'>{t("settings.recognition.siteApps")}</span>
					<Chips values={provider.processes} />
				</div>
			) : null}
			<div className='flex flex-col gap-1.5'>
				<span className='font-medium'>{t("settings.recognition.siteBrowsers")}</span>
				<Chips values={BROWSER_NAMES} />
			</div>
			<p className='rounded-md border px-3 py-2 text-muted-foreground'>{t("settings.recognition.siteNote")}</p>
		</div>
	);
}

function fileName(path: string): string {
	return path.split(/[\\/]/).pop() ?? path;
}

type PlayerConnectionStatus = inferRouterOutputs<AppRouter>["media"]["playerConnections"][number];

/** Live line of a connection: position, length and the playback bar; or why there is none. */
function ConnectionStatus({ connection }: { connection: PlayerConnectionStatus }) {
	const { t } = useTranslation();
	const { position, duration, filePath } = connection;
	if (!connection.address) {
		return (
			<>
				<span aria-hidden className='size-2 shrink-0 rounded-full bg-muted-foreground' />
				{t("settings.recognition.connectionNotFound")}
			</>
		);
	}
	if (!filePath || position == null || duration == null || duration <= 0) {
		return (
			<>
				<span aria-hidden className='size-2 shrink-0 rounded-full bg-success' />
				<span className='truncate'>{t("settings.recognition.connectionIdle")}</span>
			</>
		);
	}
	return (
		<>
			<span aria-hidden className='size-2 shrink-0 rounded-full bg-success' />
			<span className='truncate tabular-nums' title={fileName(filePath)}>
				{clock(position)} / {clock(duration)}
			</span>
			<PlaybackBar className='h-0.75 w-20 shrink-0' position={position} duration={duration} mark={null} />
		</>
	);
}

/** The connection's address and setup line, inside its group when opened. */
function ConnectionSetup({ connection, addresses }: { connection: PlayerConnectionStatus; addresses: Record<string, string> }) {
	const inputId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	return (
		<div className='flex flex-col gap-2 text-sm'>
			{connection.processes.length > 1 ? (
				<p className='text-xs text-muted-foreground'>{t("settings.recognition.connectionShared", { names: connection.processes.map(playerLabel).join(", ") })}</p>
			) : null}
			<Field>
				<FieldLabel htmlFor={inputId} className='text-xs'>
					{t("settings.recognition.connectionAddress")}
				</FieldLabel>
				<Input
					id={inputId}
					className='font-mono text-xs'
					placeholder={t("settings.recognition.connectionAuto")}
					value={addresses[connection.id] ?? ""}
					onChange={(event) => {
						form.setFieldValue("playerConnectionAddresses", { ...addresses, [connection.id]: event.target.value });
					}}
				/>
				<FieldDescription>{t("settings.recognition.connectionAutoHint", { list: connection.autoAddresses.join(", ") })}</FieldDescription>
			</Field>
			<p className='text-xs text-muted-foreground'>{t("settings.recognition.connectionSetup")}</p>
			<div className='flex flex-wrap items-center gap-2'>
				<code className='rounded-md bg-muted px-2 py-1 font-mono text-xs'>{connection.setupLine}</code>
				<Button
					type='button'
					variant='outline'
					size='sm'
					onClick={() => {
						void navigator.clipboard.writeText(connection.setupLine).catch(() => {
							/* ignore clipboard failures */
						});
					}}>
					{t("settings.recognition.copyLine")}
				</Button>
			</div>
		</div>
	);
}

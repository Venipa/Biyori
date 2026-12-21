import { t, useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import type { inferRouterOutputs } from "@trpc/server";
import { InfoIcon, PencilIcon, PlusIcon, Trash2Icon, UnplugIcon } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { cleanProcessName, cleanSiteAddress, MEDIA_PLAYERS, processOwner, STREAMING_PROVIDERS } from "@/lib/recognition-catalog";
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
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/mainview/components/ui/radio-group";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Textarea } from "@/mainview/components/ui/textarea";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { cn } from "@/mainview/lib/utils";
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

/** The detail pane opens on mpv, a player with a connection, so the feature is visible. */
const DEFAULT_PLAYER = "mpv";
const NEW_PLAYER = "new";

function MediaPlayersFields() {
	const playersEnableId = useId();
	const playersAllId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const playersEnabled = useStore(form.store, (state) => state.values.enableMediaPlayerDetection);
	const customPlayers = useStore(form.store, (state) => state.values.customMediaPlayers) ?? [];
	const addresses = useStore(form.store, (state) => state.values.playerConnectionAddresses) ?? {};
	// polled only while this page is open; the form's addresses let an unsaved path be tried
	const connections = trpc.media.playerConnections.useQuery({ addresses }, { refetchInterval: 2000 });
	// the detail pane starts on a player that has a connection, so the feature is visible
	const [shown, setShown] = useState<string>(DEFAULT_PLAYER);
	// bumping it remounts the edit form, so Cancel brings back the saved values
	const [resetKey, setResetKey] = useState(0);
	return (
		<SettingsSectionCard id='players' title={t("settings.recognition.playersTitle")} description={t("settings.recognition.playersDescription")}>
			<SettingsCheckbox name='enableMediaPlayerDetection' id={playersEnableId} label={t("settings.recognition.enablePlayers")} />
			<form.Field name='enabledMediaPlayers'>
				{(field) => {
					const selected = field.state.value ?? [];
					const selectedSet = new Set(selected);
					const options = [...MEDIA_PLAYERS, ...customPlayers];
					const allOn = options.every((option) => selectedSet.has(option.id));
					const connectionOf = (id: string) => connections.data?.find((item) => item.processes.includes(id));
					const setCustom = (next: typeof customPlayers) => form.setFieldValue("customMediaPlayers", next);
					const checkPlayer = (draft: EntryDraft, exceptId?: string): string | null => {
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
					const playerRow = (id: string, label: string) => {
						const connection = connectionOf(id);
						const connected = playersEnabled && selectedSet.has(id) && connection?.address != null;
						return (
							<li key={id} className={cn("flex items-center gap-2 rounded-md pl-1.5 hover:bg-muted/50", shown === id && "bg-muted hover:bg-muted")}>
								<Checkbox
									disabled={!playersEnabled}
									aria-label={label}
									checked={selectedSet.has(id)}
									onCheckedChange={(checked) => {
										field.handleChange(toggleId(options, selected, id, checked === true));
									}}
								/>
								<button
									type='button'
									aria-current={shown === id || undefined}
									className='flex min-w-0 flex-1 items-center gap-2 py-1 pr-2 text-left text-sm outline-none focus-visible:underline'
									onClick={() => setShown(id)}>
									<span className='truncate'>{label}</span>
									{connection ? <span aria-hidden className={cn("ml-auto size-1.5 shrink-0 rounded-full", connected ? "bg-success" : "bg-muted-foreground/60")} /> : null}
								</button>
							</li>
						);
					};
					const custom = customPlayers.find((player) => player.id === shown);
					const detail =
						shown === NEW_PLAYER ? (
							<CustomPlayerPane
								title={t("settings.recognition.addPlayer")}
								initial={{ name: "", value: "" }}
								submitLabel={t("common.add")}
								check={(draft) => checkPlayer(draft)}
								onSubmit={(draft) => {
									const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
									setCustom([...customPlayers, { id, name: draft.name, process: draft.value }]);
									field.handleChange([...selected, id]);
									setShown(id);
								}}
								onCancel={() => setShown(DEFAULT_PLAYER)}
							/>
						) : custom ? (
							<CustomPlayerPane
								key={`${custom.id}-${resetKey}`}
								title={custom.name}
								initial={{ name: custom.name, value: custom.process }}
								submitLabel={t("common.save")}
								check={(draft) => checkPlayer(draft, custom.id)}
								onSubmit={(draft) => setCustom(customPlayers.map((player) => (player.id === custom.id ? { ...player, name: draft.name, process: draft.value } : player)))}
								onCancel={() => setResetKey((key) => key + 1)}
								onRemove={() => {
									setCustom(customPlayers.filter((player) => player.id !== custom.id));
									field.handleChange(selected.filter((id) => id !== custom.id));
									setShown(DEFAULT_PLAYER);
								}}
							/>
						) : (
							<PlayerDetail
								id={shown}
								ticked={playersEnabled === true && selectedSet.has(shown)}
								connection={connectionOf(shown)}
								withConnection={(connections.data ?? []).flatMap((item) => item.processes)}
								addresses={addresses}
							/>
						);
					return (
						<div className='grid h-96 grid-cols-[13rem_1fr] overflow-hidden rounded-md border' data-disabled={!playersEnabled || undefined}>
							<ScrollArea className='min-h-0 border-r'>
								<ul className='flex flex-col gap-0.5 p-1.5'>
									<li className='mb-1 border-b px-1.5 pt-1 pb-2'>
										<Field orientation='horizontal'>
											<Checkbox
												id={playersAllId}
												disabled={!playersEnabled}
												checked={allOn}
												onCheckedChange={(checked) => {
													field.handleChange(checked === true ? options.map((option) => option.id) : []);
												}}
											/>
											<FieldLabel htmlFor={playersAllId} className='font-normal'>
												{t("settings.recognition.selectAll")}
											</FieldLabel>
										</Field>
									</li>
									{MEDIA_PLAYERS.map((player) => playerRow(player.id, playerLabel(player.id)))}
									{customPlayers.length > 0 ? (
										<li className='mt-1 flex items-center justify-between border-t px-1.5 pt-2 pb-0.5 text-xs font-medium text-muted-foreground'>
											{t("settings.recognition.yourPlayers")}
											<ExperimentalBadge hint={t("settings.recognition.experimentalPlayerHint")} />
										</li>
									) : null}
									{customPlayers.map((player) => playerRow(player.id, player.name))}
									{customPlayers.length < MAX_CUSTOM_ENTRIES ? (
										<li>
											<Button
												type='button'
												variant='ghost'
												size='sm'
												className={cn("w-full justify-start text-muted-foreground", shown === NEW_PLAYER && "bg-muted text-foreground")}
												disabled={!playersEnabled}
												onClick={() => setShown(NEW_PLAYER)}>
												<PlusIcon />
												{t("settings.recognition.addPlayer")}
											</Button>
										</li>
									) : null}
								</ul>
							</ScrollArea>
							<ScrollArea className='min-h-0'>{detail}</ScrollArea>
						</div>
					);
				}}
			</form.Field>
		</SettingsSectionCard>
	);
}

/** Right pane for your own player: name and program, with Remove when it exists. */
function CustomPlayerPane({
	title,
	initial,
	submitLabel,
	check,
	onSubmit,
	onCancel,
	onRemove,
}: {
	title: string;
	initial: EntryDraft;
	submitLabel: string;
	check: (draft: EntryDraft) => string | null;
	onSubmit: (draft: EntryDraft) => void;
	onCancel: () => void;
	onRemove?: () => void;
}) {
	const { t } = useTranslation();
	return (
		<div className='flex flex-col gap-3 p-4'>
			<div className='flex items-center gap-2'>
				<span className='min-w-0 truncate text-sm font-medium'>{title}</span>
				<ExperimentalBadge hint={t("settings.recognition.experimentalPlayerHint")} />
				{onRemove ? (
					<Button type='button' variant='ghost' size='sm' className='ml-auto text-muted-foreground' onClick={onRemove}>
						<Trash2Icon />
						{t("settings.recognition.removeEntry", { name: title })}
					</Button>
				) : null}
			</div>
			<p className='text-xs text-muted-foreground'>{t("settings.recognition.experimentalPlayerHint")}</p>
			<CustomEntryForm
				initial={initial}
				valueLabel={t("settings.recognition.playerProgram")}
				clean={cleanProcessName}
				check={check}
				submitLabel={submitLabel}
				onSubmit={onSubmit}
				onCancel={onCancel}
			/>
		</div>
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
	const streamAllId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const streamingEnabled = useStore(form.store, (state) => state.values.enableStreamingDetection);
	const customSites = useStore(form.store, (state) => state.values.customStreamingProviders) ?? [];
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
					const allOn = options.every((option) => selectedSet.has(option.id));
					return (
						<ScrollArea className='h-auto max-h-72 rounded-md border bg-background' viewportClassName='h-auto max-h-72'>
							<ul className='flex flex-col gap-2 p-2'>
								<li className='border-b pb-1'>
									<Field orientation='horizontal'>
										<Checkbox
											id={streamAllId}
											disabled={!streamingEnabled}
											checked={allOn}
											onCheckedChange={(checked) => {
												field.handleChange(checked === true ? options.map((option) => option.id) : []);
											}}
										/>
										<FieldLabel htmlFor={streamAllId} className='font-normal'>
											{t("settings.recognition.selectAll")}
										</FieldLabel>
									</Field>
								</li>
								{STREAMING_PROVIDERS.map((provider) => {
									const itemId = `${streamAllId}-${provider.id}`;
									return (
										<li key={provider.id} className='pl-4'>
											<Field orientation='horizontal'>
												<Checkbox
													id={itemId}
													disabled={!streamingEnabled}
													checked={selectedSet.has(provider.id)}
													onCheckedChange={(checked) => {
														field.handleChange(toggleId(options, selected, provider.id, checked === true));
													}}
												/>
												<FieldLabel htmlFor={itemId} className='font-normal'>
													{providerLabel(provider.id)}
												</FieldLabel>
											</Field>
										</li>
									);
								})}
								<CustomEntryRows
									entries={customSites.map((site) => ({ id: site.id, name: site.name, value: site.address }))}
									selected={selected}
									disabled={!streamingEnabled}
									copy={{
										header: t("settings.recognition.yourSites"),
										add: t("settings.recognition.addSite"),
										valueLabel: t("settings.recognition.siteAddress"),
										emptyValue: t("settings.recognition.siteMatchesTitle"),
										hint: t("settings.recognition.experimentalSiteHint"),
									}}
									clean={cleanSiteAddress}
									check={(draft, exceptId) => {
										const names = [
											...STREAMING_PROVIDERS.flatMap((provider) => [providerLabel(provider.id), provider.titlePattern]),
											...customSites.filter((site) => site.id !== exceptId).map((site) => site.name),
										];
										return names.some((name) => name.toLowerCase() === draft.name.toLowerCase()) ? t("settings.recognition.siteNameTaken") : null;
									}}
									onEntries={(next) =>
										form.setFieldValue(
											"customStreamingProviders",
											next.map((entry) => ({ id: entry.id, name: entry.name, address: entry.value })),
										)
									}
									onSelected={(next) => field.handleChange(next)}
									onToggle={(id, on) => field.handleChange(toggleId(options, selected, id, on))}
								/>
							</ul>
						</ScrollArea>
					);
				}}
			</form.Field>
		</SettingsSectionCard>
	);
}

const MAX_CUSTOM_ENTRIES = 50;

type CustomEntry = { id: string; name: string; value: string };
type EntryDraft = { name: string; value: string };

type CustomEntryCopy = { header: string; add: string; valueLabel: string; emptyValue: string; hint: string };

/** Your own sites/players: "+ Add" opens an inline form; only these rows can be edited or removed. */
function CustomEntryRows({
	entries,
	selected,
	disabled,
	copy,
	clean,
	check,
	onEntries,
	onSelected,
	onToggle,
}: {
	entries: CustomEntry[];
	selected: string[];
	disabled: boolean;
	copy: CustomEntryCopy;
	clean: (value: string) => string;
	/** Error text for a draft (already cleaned), or null; exceptId is the entry being edited. */
	check: (draft: EntryDraft, exceptId?: string) => string | null;
	onEntries: (next: CustomEntry[]) => void;
	onSelected: (next: string[]) => void;
	onToggle: (id: string, checked: boolean) => void;
}) {
	const { t } = useTranslation();
	const baseId = useId();
	const [editing, setEditing] = useState<string | null>(null);
	const add = (draft: EntryDraft) => {
		const id = `custom-${crypto.randomUUID().slice(0, 8)}`;
		onEntries([...entries, { id, ...draft }]);
		onSelected([...selected, id]);
		setEditing(null);
	};
	const save = (id: string, draft: EntryDraft) => {
		onEntries(entries.map((entry) => (entry.id === id ? { id, ...draft } : entry)));
		setEditing(null);
	};
	const remove = (id: string) => {
		onEntries(entries.filter((entry) => entry.id !== id));
		onSelected(selected.filter((item) => item !== id));
	};
	return (
		<>
			{entries.length > 0 || editing === "new" ? (
				<li className='mt-1 flex items-center justify-between border-t pt-2 pr-1 pb-0.5 pl-4 text-xs font-medium text-muted-foreground'>
					{copy.header}
					<ExperimentalBadge hint={copy.hint} />
				</li>
			) : null}
			{entries.map((entry) => {
				if (editing === entry.id) {
					return (
						<li key={entry.id} className='pl-4'>
							<CustomEntryForm
								initial={entry}
								valueLabel={copy.valueLabel}
								clean={clean}
								check={(draft) => check(draft, entry.id)}
								submitLabel={t("common.save")}
								onSubmit={(draft) => save(entry.id, draft)}
								onCancel={() => setEditing(null)}
							/>
						</li>
					);
				}
				const itemId = `${baseId}-${entry.id}`;
				return (
					<li key={entry.id} className='group flex items-center gap-1 rounded-md pl-4 hover:bg-muted/50'>
						<Field orientation='horizontal' className='flex-1'>
							<Checkbox id={itemId} disabled={disabled} checked={selected.includes(entry.id)} onCheckedChange={(checked) => onToggle(entry.id, checked === true)} />
							<FieldLabel htmlFor={itemId} className='flex flex-col items-start gap-0 font-normal'>
								<span>{entry.name}</span>
								<span className='text-xs text-muted-foreground'>{entry.value || copy.emptyValue}</span>
							</FieldLabel>
						</Field>
						<div className='flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100'>
							<Button
								type='button'
								variant='ghost'
								size='icon-xs'
								disabled={disabled}
								aria-label={t("settings.recognition.editEntry", { name: entry.name })}
								onClick={() => setEditing(entry.id)}>
								<PencilIcon />
							</Button>
							<Button
								type='button'
								variant='ghost'
								size='icon-xs'
								disabled={disabled}
								aria-label={t("settings.recognition.removeEntry", { name: entry.name })}
								onClick={() => remove(entry.id)}>
								<Trash2Icon />
							</Button>
						</div>
					</li>
				);
			})}
			{editing === "new" ? (
				<li className='pl-4'>
					<CustomEntryForm
						initial={{ name: "", value: "" }}
						valueLabel={copy.valueLabel}
						clean={clean}
						check={(draft) => check(draft)}
						submitLabel={t("common.add")}
						onSubmit={add}
						onCancel={() => setEditing(null)}
					/>
				</li>
			) : entries.length < MAX_CUSTOM_ENTRIES ? (
				<li className='flex items-center justify-between pr-1 pl-2.5'>
					<Button type='button' variant='ghost' size='sm' className='text-muted-foreground' disabled={disabled} onClick={() => setEditing("new")}>
						<PlusIcon />
						{copy.add}
					</Button>
					{entries.length === 0 ? <ExperimentalBadge hint={copy.hint} /> : null}
				</li>
			) : null}
		</>
	);
}

function CustomEntryForm({
	initial,
	valueLabel,
	clean,
	check,
	submitLabel,
	onSubmit,
	onCancel,
}: {
	initial: EntryDraft;
	valueLabel: string;
	clean: (value: string) => string;
	check: (draft: EntryDraft) => string | null;
	submitLabel: string;
	onSubmit: (draft: EntryDraft) => void;
	onCancel: () => void;
}) {
	const { t } = useTranslation();
	const nameId = useId();
	const valueId = useId();
	const [draft, setDraft] = useState(initial);
	const [error, setError] = useState<string | null>(null);
	const value = clean(draft.value);
	const submit = () => {
		const name = draft.name.trim();
		const problem = name ? check({ name, value }) : t("settings.recognition.entryNameRequired");
		if (problem) {
			setError(problem);
			return;
		}
		onSubmit({ name, value });
	};
	// Enter must not submit the whole settings form; Escape closes only this form.
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Enter") {
			event.preventDefault();
			submit();
		} else if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			onCancel();
		}
	};
	return (
		<div className='my-1 flex flex-col gap-1.5 rounded-lg bg-muted/30 p-1.5'>
			<div className='flex gap-1.5'>
				<label className='sr-only' htmlFor={nameId}>
					{t("settings.recognition.entryName")}
				</label>
				<Input
					id={nameId}
					autoFocus
					className='h-7'
					maxLength={60}
					placeholder={t("settings.recognition.entryName")}
					value={draft.name}
					aria-invalid={error ? true : undefined}
					onChange={(event) => {
						setDraft({ ...draft, name: event.target.value });
						setError(null);
					}}
					onKeyDown={onKeyDown}
				/>
				<label className='sr-only' htmlFor={valueId}>
					{valueLabel}
				</label>
				<Input
					id={valueId}
					className='h-7'
					maxLength={200}
					placeholder={valueLabel}
					value={draft.value}
					onChange={(event) => {
						setDraft({ ...draft, value: event.target.value });
						setError(null);
					}}
					onKeyDown={onKeyDown}
				/>
			</div>
			{error ? <p className='text-xs text-destructive'>{error}</p> : null}
			{value && value !== draft.value.trim() ? <p className='text-xs text-muted-foreground'>{t("settings.recognition.entrySavedAs", { value })}</p> : null}
			<div className='flex justify-end gap-1.5'>
				<Button type='button' variant='ghost' size='sm' onClick={onCancel}>
					{t("common.cancel")}
				</Button>
				<Button type='button' size='sm' onClick={submit}>
					{submitLabel}
				</Button>
			</div>
		</div>
	);
}

function ExperimentalBadge({ hint }: { hint: string }) {
	const { t } = useTranslation();
	return (
		<Badge variant='outline' size='sm' className='h-3.5 px-1 text-[0.625rem] leading-none border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400' title={hint}>
			{t("settings.recognition.experimental")}
		</Badge>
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

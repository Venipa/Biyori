import { t, useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useId } from "react";
import { TORRENT_RELEASE_FEEDS, TORRENT_SEARCH_FEEDS, type TorrentFeedOption, torrentSearchUrlForFeed } from "@/lib/torrent-feeds";

function feedLabel(id: string): string {
	switch (id) {
		case "nyaa":
			return t("feeds.nyaa");
		case "subsplease":
			return t("feeds.subsplease");
		case "tokyotosho":
			return t("feeds.tokyotosho");
		case "anidex":
			return t("feeds.anidex");
		case "nyaanet":
			return t("feeds.nyaanet");
		default:
			return id;
	}
}

function feedOptions(feeds: readonly TorrentFeedOption[]): Array<{ value: string; label: string }> {
	return feeds.map((feed) => ({ value: feed.value, label: feedLabel(feed.id) }));
}

import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { SettingsSwitch } from "@/mainview/components/app/settings/settings-switch";
import { SettingsToggleGroup } from "@/mainview/components/app/settings/settings-toggle-group";
import { EditableSelect } from "@/mainview/components/app/shared/editable-select";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText } from "@/mainview/components/ui/input-group";
import { RadioGroup, RadioGroupItem } from "@/mainview/components/ui/radio-group";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { pickFilePath, pickLibraryFolderPath } from "@/mainview/lib/library-folder";
import { TorrentFiltersTab } from "./torrent-filters-tab";

export function TorrentsGeneralPanel() {
	const { t } = useTranslation();
	const sortByOptions = [
		{ value: "episode_number", label: t("settings.torrents.episodeNumber") },
		{ value: "release_date", label: t("settings.torrents.releaseDate") },
	];
	const sortOrderOptions = [
		{ value: "ascending", label: t("settings.torrents.ascending") },
		{ value: "descending", label: t("settings.torrents.descending") },
	];
	const rssId = useId();
	const searchId = useId();
	const intervalId = useId();
	const notifyId = useId();
	const downloadId = useId();
	const sortById = useId();
	const sortOrderId = useId();
	const flareId = useId();
	const { form } = useSettingsForm();

	return (
		<>
			<SettingsSectionCard title={t("settings.torrents.sourcesTitle")} description={t("settings.torrents.sourcesDescription")}>
				<form.Field name='rssFeedUrl'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={rssId}>{t("settings.torrents.rssCheck")}</FieldLabel>
							<EditableSelect
								id={rssId}
								value={typeof field.state.value === "string" ? field.state.value : ""}
								onChange={(next) => {
									field.handleChange(next);
									form.setFieldValue("rssSearchUrl", torrentSearchUrlForFeed(next));
								}}
								options={feedOptions(TORRENT_RELEASE_FEEDS)}
								invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<form.Field name='rssSearchUrl'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={searchId}>{t("settings.torrents.rssSearch")}</FieldLabel>
							<EditableSelect
								id={searchId}
								value={typeof field.state.value === "string" ? field.state.value : ""}
								onChange={field.handleChange}
								options={feedOptions(TORRENT_SEARCH_FEEDS)}
								invalid={!field.state.meta.isValid}
							/>
							<FieldDescription>{t("settings.torrents.searchHint")}</FieldDescription>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<Field>
					<FieldLabel htmlFor={flareId}>{t("settings.torrents.flareSolverr")}</FieldLabel>
					<InputGroup>
						<form.Field name='torrentFlareSolverrUrl'>{(field) => <InputGroupInput id={flareId} placeholder='http://localhost:8191' {...textInputProps(field)} />}</form.Field>
					</InputGroup>
					<FieldDescription>{t("settings.torrents.flareSolverrHint")}</FieldDescription>
					<SettingsFieldError name='torrentFlareSolverrUrl' />
				</Field>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.torrents.automationTitle")}>
				<SettingsSwitch name='checkTorrentsAutomatically' label={t("settings.torrents.checkAuto")} description={t("settings.torrents.checkAutoHint")}>
					<Field>
						<FieldLabel htmlFor={intervalId}>{t("settings.torrents.interval")}</FieldLabel>
						<InputGroup className='w-40'>
							<form.Field name='torrentCheckIntervalMinutes'>{(field) => <InputGroupInput id={intervalId} type='number' {...numberInputProps(field)} />}</form.Field>
							<InputGroupAddon align='inline-end'>
								<InputGroupText>{t("settings.torrents.minutes")}</InputGroupText>
							</InputGroupAddon>
						</InputGroup>
						<SettingsFieldError name='torrentCheckIntervalMinutes' />
					</Field>
					<form.Field name='newTorrentAction'>
						{(field) => (
							<Field data-invalid={!field.state.meta.isValid || undefined}>
								<FieldLabel>{t("settings.torrents.whenNew")}</FieldLabel>
								<RadioGroup
									value={field.state.value}
									onValueChange={(value) => {
										if (typeof value === "string") {
											field.handleChange(value as typeof field.state.value);
										}
									}}>
									<Field orientation='horizontal'>
										<RadioGroupItem value='notify' id={notifyId} />
										<FieldLabel htmlFor={notifyId} className='font-normal'>
											{t("settings.torrents.notify")}
										</FieldLabel>
									</Field>
									<Field orientation='horizontal'>
										<RadioGroupItem value='download' id={downloadId} />
										<FieldLabel htmlFor={downloadId} className='font-normal'>
											{t("settings.torrents.downloadNow")}
										</FieldLabel>
									</Field>
								</RadioGroup>
								<FieldError errors={field.state.meta.errors} />
							</Field>
						)}
					</form.Field>
				</SettingsSwitch>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.torrents.queueTitle")}>
				<form.Field name='torrentDownloadSortBy'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={sortById}>{t("settings.torrents.sortBy")}</FieldLabel>
							<SettingsToggleGroup
								id={sortById}
								value={typeof field.state.value === "string" ? field.state.value : "episode_number"}
								onValueChange={(value) => field.handleChange(value as typeof field.state.value)}
								options={sortByOptions}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<form.Field name='torrentDownloadSortOrder'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={sortOrderId}>{t("settings.torrents.order")}</FieldLabel>
							<SettingsToggleGroup
								id={sortOrderId}
								value={typeof field.state.value === "string" ? field.state.value : "ascending"}
								onValueChange={(value) => field.handleChange(value as typeof field.state.value)}
								options={sortOrderOptions}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
			</SettingsSectionCard>
			<DownloadLocationFields />
			<TorrentClientFields />
		</>
	);
}

export function TorrentsFiltersPanel() {
	const { t } = useTranslation();
	return (
		<SettingsSectionCard title={t("settings.torrents.filtersTitle")} description={t("settings.torrents.filtersDescription")}>
			<TorrentFiltersTab />
		</SettingsSectionCard>
	);
}

function DownloadLocationFields() {
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const useAnimeFolder = useStore(form.store, (state) => state.values.torrentUseAnimeFolder);
	return (
		<SettingsSectionCard title={t("settings.torrents.locationTitle")} description={t("settings.torrents.locationDescription")}>
			<SettingsSwitch name='torrentUseAnimeFolder' label={t("settings.torrents.useAnimeFolder")} description={t("settings.torrents.useAnimeFolderHint")}>
				<SettingsSwitch name='torrentFallbackOnFolder' label={t("settings.torrents.fallback")} description={t("settings.torrents.fallbackHint")}>
					<DownloadDirField label={t("settings.torrents.fallbackFolder")} />
				</SettingsSwitch>
			</SettingsSwitch>
			{/* without anime folders every download goes here */}
			{useAnimeFolder ? null : <DownloadDirField label={t("settings.torrents.downloadFolder")} />}
			<SettingsSwitch name='torrentCreateSubfolder' label={t("settings.torrents.createSubfolder")} description={t("settings.torrents.createSubfolderHint")} />
		</SettingsSectionCard>
	);
}

function DownloadDirField({ label }: { label: string }) {
	const id = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<InputGroup>
				<form.Field name='torrentDownloadDir'>{(field) => <InputGroupInput id={id} {...textInputProps(field)} />}</form.Field>
				<InputGroupAddon align='inline-end'>
					<InputGroupButton
						variant='outline'
						onClick={() => {
							void pickLibraryFolderPath().then((path) => {
								if (path) {
									form.setFieldValue("torrentDownloadDir", path);
								}
							});
						}}>
						{t("settings.torrents.browse")}
					</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>
			<SettingsFieldError name='torrentDownloadDir' />
		</Field>
	);
}

function TorrentClientFields() {
	const appDefaultId = useId();
	const appCustomId = useId();
	const appPathId = useId();
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const appMode = useStore(form.store, (state) => state.values.torrentAppMode);
	const customApp = appMode === "custom";
	return (
		<SettingsSectionCard title={t("settings.torrents.clientTitle")}>
			<SettingsSwitch name='torrentAppOpen' label={t("settings.torrents.openTorrent")} description={t("settings.torrents.openTorrentHint")}>
				<form.Field name='torrentAppMode'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<RadioGroup
								value={field.state.value}
								onValueChange={(value) => {
									if (typeof value === "string") {
										field.handleChange(value as typeof field.state.value);
									}
								}}>
								<Field orientation='horizontal'>
									<RadioGroupItem value='default' id={appDefaultId} />
									<FieldLabel htmlFor={appDefaultId} className='font-normal'>
										{t("settings.torrents.defaultApp")}
									</FieldLabel>
								</Field>
								<Field orientation='horizontal'>
									<RadioGroupItem value='custom' id={appCustomId} />
									<FieldLabel htmlFor={appCustomId} className='font-normal'>
										{t("settings.torrents.customApp")}
									</FieldLabel>
								</Field>
							</RadioGroup>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<Field data-disabled={!customApp || undefined}>
					<FieldLabel htmlFor={appPathId} className='sr-only'>
						{t("settings.torrents.clientPath")}
					</FieldLabel>
					<InputGroup>
						<form.Field name='torrentAppPath'>{(field) => <InputGroupInput id={appPathId} disabled={!customApp} {...textInputProps(field)} />}</form.Field>
						<InputGroupAddon align='inline-end'>
							<InputGroupButton
								variant='outline'
								disabled={!customApp}
								onClick={() => {
									void pickFilePath().then((path) => {
										if (path) {
											form.setFieldValue("torrentAppPath", path);
										}
									});
								}}>
								{t("settings.torrents.browse")}
							</InputGroupButton>
						</InputGroupAddon>
					</InputGroup>
					<SettingsFieldError name='torrentAppPath' />
				</Field>
			</SettingsSwitch>
		</SettingsSectionCard>
	);
}

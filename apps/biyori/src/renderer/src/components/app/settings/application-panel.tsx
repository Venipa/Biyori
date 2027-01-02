import { t, useTranslation } from "@biyori/translations/react";
import { UI_LOCALES } from "@biyori/translations/ui-locales";
import { useId } from "react";
import type { HideableSidebarPage } from "@/lib/schemas/app-settings";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { SettingsFontPicker } from "@/mainview/components/app/settings/settings-font-picker";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsPageNav } from "@/mainview/components/app/settings/settings-page-nav";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { SettingsSelect } from "@/mainview/components/app/settings/settings-select";
import { SettingsShownItems } from "@/mainview/components/app/settings/settings-shown-items";
import { SettingsSwitch } from "@/mainview/components/app/settings/settings-switch";
import { SettingsTitleSections } from "@/mainview/components/app/settings/settings-title-sections";
import { useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Field, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { Textarea } from "@/mainview/components/ui/textarea";
import { textInputProps } from "@/mainview/lib/form-inputs";
import { listStatusSchema } from "@/shared/list";
import { parseUpdateChannel } from "@/shared/updater";

const UI_ZOOM_OPTIONS = [
	{ value: "75", label: "75%" },
	{ value: "90", label: "90%" },
	{ value: "100", label: "100%" },
	{ value: "110", label: "110%" },
	{ value: "125", label: "125%" },
	{ value: "150", label: "150%" },
] as const;

// shown in px, stored as rem of the 16px browser default
const UI_FONT_SIZE_OPTIONS = [10, 11, 12, 13, 14, 15, 16].map((px) => ({ value: String(px / 16), label: `${px}px` }));

function listStatusLabel(status: string): string {
	switch (status) {
		case "Currently watching":
			return t("settings.listStatus.currentlyWatching");
		case "Completed":
			return t("settings.listStatus.completed");
		case "On hold":
			return t("settings.listStatus.onHold");
		case "Dropped":
			return t("settings.listStatus.dropped");
		case "Plan to watch":
			return t("settings.listStatus.planToWatch");
		default:
			return status;
	}
}

export function ApplicationPanel() {
	const { t } = useTranslation();
	const localeOptions = UI_LOCALES.map((item) => ({
		value: item.id,
		label: item.nativeLabel,
		disabled: !item.ready,
		hint: item.ready ? undefined : t("settings.application.languageToBeAdded"),
	}));
	const titleLanguageOptions = [
		{ value: "Romaji", label: t("settings.application.romaji") },
		{ value: "English", label: t("settings.application.english") },
		{ value: "Native", label: t("settings.application.native") },
	];
	const listStatusOptions = listStatusSchema.options.map((status) => ({
		value: status,
		label: listStatusLabel(status),
	}));
	const service = useActiveService();
	const sidebarPages: { id: HideableSidebarPage; label: string }[] = [
		{ id: "storage", label: t("nav.storage") },
		{ id: "history", label: t("nav.history") },
		{ id: "statistics", label: t("nav.statistics") },
		...(service === "anilist" ? [{ id: "calendar" as const, label: t("nav.calendar") }] : []),
		{ id: "seasons", label: t("nav.seasons") },
		{ id: "torrents", label: t("nav.torrents") },
	];
	const titleLanguageId = useId();
	const uiLocaleId = useId();
	const firstDayId = useId();
	const firstDayOptions = [
		{ value: "monday", label: t("settings.application.monday") },
		{ value: "sunday", label: t("settings.application.sunday") },
	];
	const uiZoomId = useId();
	const uiFontId = useId();
	const uiFontSizeId = useId();
	const defaultAddToListStatusId = useId();
	const updateChannelId = useId();
	const externalLinksId = useId();
	const { form } = useSettingsForm();

	return (
		<SettingsPageNav>
			<SettingsSectionCard id='titles' title={t("settings.application.titlesTitle")} description={t("settings.application.titlesDescription")}>
				<form.Field name='titleLanguage'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={titleLanguageId}>{t("settings.application.titleLanguage")}</FieldLabel>
							<SettingsSelect
								id={titleLanguageId}
								value={typeof field.state.value === "string" ? field.state.value : "Romaji"}
								onValueChange={(value) => field.handleChange(value as typeof field.state.value)}
								options={titleLanguageOptions}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
			</SettingsSectionCard>
			<SettingsSectionCard id='display' title={t("settings.application.displayTitle")} description={t("settings.application.displayDescription")}>
				<form.Field name='uiLocale'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={uiLocaleId}>{t("settings.application.language")}</FieldLabel>
							<SettingsSelect
								id={uiLocaleId}
								value={typeof field.state.value === "string" ? field.state.value : "en"}
								onValueChange={field.handleChange}
								options={localeOptions}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<form.Field name='firstDayOfWeek'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={firstDayId}>{t("settings.application.firstDayOfWeek")}</FieldLabel>
							<SettingsSelect
								id={firstDayId}
								value={typeof field.state.value === "string" ? field.state.value : "monday"}
								onValueChange={(value) => field.handleChange(value as typeof field.state.value)}
								options={firstDayOptions}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<form.Field name='uiZoom'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={uiZoomId}>{t("settings.application.zoom")}</FieldLabel>
							<SettingsSelect
								id={uiZoomId}
								value={String(typeof field.state.value === "number" ? field.state.value : 100)}
								onValueChange={(value) => field.handleChange(Number(value))}
								options={UI_ZOOM_OPTIONS}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<form.Field name='uiFont'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={uiFontId}>{t("settings.application.font")}</FieldLabel>
							<SettingsFontPicker
								id={uiFontId}
								value={typeof field.state.value === "string" ? field.state.value : ""}
								onValueChange={field.handleChange}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<form.Field name='uiFontSize'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={uiFontSizeId}>{t("settings.application.fontSize")}</FieldLabel>
							<SettingsSelect
								id={uiFontSizeId}
								value={String(typeof field.state.value === "number" ? field.state.value : 1)}
								onValueChange={(value) => field.handleChange(Number(value))}
								options={UI_FONT_SIZE_OPTIONS}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
			</SettingsSectionCard>
			<SettingsSectionCard id='visibility' title={t("settings.application.visibilityTitle")} description={t("settings.application.visibilityDescription")}>
				<SettingsTitleSections />
				<SettingsSwitch
					name='dimWatchedRecommendations'
					label={t("settings.application.dimWatchedRecommendations")}
					description={t("settings.application.dimWatchedRecommendationsHint")}
				/>
				<SettingsShownItems name='hiddenSidebarPages' label={t("settings.application.visibleSidebarPages")} items={sidebarPages} />
			</SettingsSectionCard>
			<SettingsSectionCard id='addToList' title={t("settings.application.addToListTitle")} description={t("settings.application.addToListDescription")}>
				<form.Field name='defaultAddToListStatus'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={defaultAddToListStatusId}>{t("settings.application.defaultStatus")}</FieldLabel>
							<SettingsSelect
								id={defaultAddToListStatusId}
								value={typeof field.state.value === "string" ? field.state.value : "Plan to watch"}
								onValueChange={(value) => field.handleChange(value as typeof field.state.value)}
								options={listStatusOptions}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
			</SettingsSectionCard>
			<SettingsSectionCard id='startup' title={t("settings.application.startupTitle")}>
				<SettingsSwitch name='autostart' label={t("settings.application.autostart")} description={t("settings.application.autostartHint")}>
					<SettingsSwitch name='autostartTray' label={t("settings.application.autostartTray")} description={t("settings.application.autostartTrayHint")} />
				</SettingsSwitch>
			</SettingsSectionCard>
			<SettingsSectionCard id='updates' title={t("settings.application.updatesTitle")} description={t("settings.application.updatesDescription")}>
				<form.Field name='updateChannel'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={updateChannelId}>{t("settings.application.releaseChannel")}</FieldLabel>
							<SettingsSelect
								id={updateChannelId}
								value={parseUpdateChannel(field.state.value)}
								onValueChange={(value) => field.handleChange(parseUpdateChannel(value))}
								options={[
									{ value: "stable", label: t("update.stable") },
									{ value: "beta", label: t("update.beta") },
									{ value: "alpha", label: t("update.alpha") },
								]}
								aria-invalid={!field.state.meta.isValid}
							/>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
			</SettingsSectionCard>
			<SettingsSectionCard id='tray' title={t("settings.application.trayTitle")}>
				<SettingsSwitch name='closeToTray' label={t("settings.application.closeToTray")} description={t("settings.application.closeToTrayHint")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='privacy' title={t("settings.application.privacyTitle")} description={t("settings.application.privacyDescription")}>
				<SettingsSwitch name='sendCrashReports' label={t("settings.application.sendCrashReports")} />
			</SettingsSectionCard>
			<SettingsSectionCard id='externalLinks' title={t("settings.application.externalLinksTitle")} description={t("settings.application.externalLinksDescription")}>
				<Field>
					<form.Field name='externalLinks'>{(field) => <Textarea id={externalLinksId} className='min-h-28 font-mono text-xs' {...textInputProps(field)} />}</form.Field>
					<SettingsFieldError name='externalLinks' />
				</Field>
			</SettingsSectionCard>
		</SettingsPageNav>
	);
}

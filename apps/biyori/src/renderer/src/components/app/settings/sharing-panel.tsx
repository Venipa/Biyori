import { useTranslation } from "@biyori/translations/react";
import { useId } from "react";
import { SettingsCheckbox } from "@/mainview/components/app/settings/settings-checkbox";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { Field, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";

export function SharingPanel() {
	const { t } = useTranslation();
	const presenceId = useId();
	const elapsedId = useId();
	const httpId = useId();
	const portId = useId();
	const clientId = useId();
	const { form } = useSettingsForm();

	return (
		<>
			<SettingsSectionCard title={t("settings.sharing.discordTitle")} description={t("settings.sharing.discordDescription")}>
				<SettingsCheckbox name='updateRichPresence' id={presenceId} label={t("settings.sharing.updatePresence")} />
				<Field>
					<FieldLabel htmlFor={clientId}>{t("settings.sharing.applicationId")}</FieldLabel>
					<form.Field name='discordApplicationId'>
						{(field) => <Input id={clientId} placeholder={t("settings.sharing.applicationIdPlaceholder")} {...textInputProps(field)} />}
					</form.Field>
					<SettingsFieldError name='discordApplicationId' />
				</Field>
				<SettingsCheckbox name='showElapsedTime' id={elapsedId} label={t("settings.sharing.elapsed")} />
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.sharing.httpTitle")} description={t("settings.sharing.httpDescription")}>
				<SettingsCheckbox name='enableHttp' id={httpId} label={t("settings.sharing.enableHttp")} />
				<Field>
					<FieldLabel htmlFor={portId}>{t("settings.sharing.port")}</FieldLabel>
					<form.Field name='httpPort'>{(field) => <Input id={portId} type='number' className='w-28' {...numberInputProps(field)} />}</form.Field>
					<SettingsFieldError name='httpPort' />
				</Field>
				<FieldDescription>{t("settings.sharing.httpHint")}</FieldDescription>
			</SettingsSectionCard>
		</>
	);
}

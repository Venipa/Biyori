import { useTranslation } from "@biyori/translations/react";
import { TriangleAlertIcon } from "lucide-react";
import { useId } from "react";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { Alert, AlertDescription, AlertTitle } from "@/mainview/components/ui/alert";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Field, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/mainview/components/ui/input-group";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { pickLibraryFolderPath } from "@/mainview/lib/library-folder";

export function AdvancedPanel() {
	const { t } = useTranslation();
	const themeId = useId();
	const sizeId = useId();
	const intervalId = useId();
	const magnetId = useId();
	const torrentFileId = useId();
	const archiveId = useId();
	const { form } = useSettingsForm();

	return (
		<>
			<Alert>
				<TriangleAlertIcon />
				<AlertTitle>{t("settings.advanced.warningTitle")}</AlertTitle>
				<AlertDescription>{t("settings.advanced.warning")}</AlertDescription>
			</Alert>
			<SettingsSectionCard title={t("settings.advanced.interfaceTitle")}>
				<Field>
					<FieldLabel htmlFor={themeId}>{t("settings.advanced.uiTheme")}</FieldLabel>
					<form.Field name='uiTheme'>{(field) => <Input id={themeId} className='max-w-64 font-mono text-xs' {...textInputProps(field)} />}</form.Field>
					<SettingsFieldError name='uiTheme' />
				</Field>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.advanced.libraryTitle")}>
				<Field>
					<FieldLabel htmlFor={sizeId}>{t("settings.advanced.fileSize")}</FieldLabel>
					<form.Field name='fileSizeThreshold'>{(field) => <Input id={sizeId} type='number' className='max-w-40 font-mono text-xs' {...numberInputProps(field)} />}</form.Field>
					<SettingsFieldError name='fileSizeThreshold' />
				</Field>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.advanced.recognitionTitle")}>
				<Field>
					<FieldLabel htmlFor={intervalId}>{t("settings.advanced.detectionInterval")}</FieldLabel>
					<form.Field name='mediaDetectionInterval'>
						{(field) => <Input id={intervalId} type='number' className='max-w-40 font-mono text-xs' {...numberInputProps(field)} />}
					</form.Field>
					<SettingsFieldError name='mediaDetectionInterval' />
				</Field>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.advanced.torrentsTitle")}>
				<form.Field name='torrentUseMagnet'>
					{(field) => (
						<Field orientation='horizontal' data-invalid={!field.state.meta.isValid || undefined}>
							<Checkbox
								id={magnetId}
								checked={Boolean(field.state.value)}
								onCheckedChange={(checked) => {
									field.handleChange(checked === true);
								}}
							/>
							<FieldLabel htmlFor={magnetId} className='font-normal'>
								{t("settings.advanced.useMagnet")}
							</FieldLabel>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<Field>
					<FieldLabel htmlFor={torrentFileId}>{t("settings.advanced.torrentPath")}</FieldLabel>
					<InputGroup>
						<form.Field name='torrentFileDownloadPath'>{(field) => <InputGroupInput id={torrentFileId} className='font-mono text-xs' {...textInputProps(field)} />}</form.Field>
						<InputGroupAddon align='inline-end'>
							<InputGroupButton
								variant='outline'
								onClick={() => {
									void pickLibraryFolderPath().then((path) => {
										if (path) {
											form.setFieldValue("torrentFileDownloadPath", path);
										}
									});
								}}>
								{t("settings.advanced.browse")}
							</InputGroupButton>
						</InputGroupAddon>
					</InputGroup>
					<SettingsFieldError name='torrentFileDownloadPath' />
				</Field>
				<Field>
					<FieldLabel htmlFor={archiveId}>{t("settings.advanced.archiveLimit")}</FieldLabel>
					<form.Field name='torrentArchiveMaxCount'>
						{(field) => <Input id={archiveId} type='number' className='max-w-40 font-mono text-xs' {...numberInputProps(field)} />}
					</form.Field>
					<SettingsFieldError name='torrentArchiveMaxCount' />
				</Field>
			</SettingsSectionCard>
		</>
	);
}

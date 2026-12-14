import { useTranslation } from "@biyori/translations/react";
import { TriangleAlertIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { LinuxDisplayServer } from "@/lib/schemas/app-settings";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { SettingsToggleGroup } from "@/mainview/components/app/settings/settings-toggle-group";
import { Alert, AlertDescription, AlertTitle } from "@/mainview/components/ui/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/mainview/components/ui/alert-dialog";
import { Button } from "@/mainview/components/ui/button";
import { Field, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/mainview/components/ui/input-group";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { pickLibraryFolderPath } from "@/mainview/lib/library-folder";
import { trpc } from "@/mainview/trpc";

export function AdvancedPanel() {
	const { t } = useTranslation();
	const sizeId = useId();
	const intervalId = useId();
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
			<LinuxDisplayCard />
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

/** Linux only: Chromium's display server. It applies on the next start, so a saved change offers a restart. */
function LinuxDisplayCard() {
	const { t } = useTranslation();
	const id = useId();
	const { form } = useSettingsForm();
	const state = trpc.desktop.linuxDisplay.useQuery().data;
	const saved = trpc.settings.get.useQuery().data?.linuxDisplayServer;
	const restart = trpc.desktop.restartApp.useMutation();
	const [asking, setAsking] = useState(false);
	// ask once per saved change, not when the page opens with a change still pending
	const lastSaved = useRef(saved);
	useEffect(() => {
		if (state && saved && lastSaved.current && saved !== lastSaved.current && saved !== state.startedWith) {
			setAsking(true);
		}
		lastSaved.current = saved;
	}, [saved, state]);
	if (!state?.linux) {
		return null;
	}
	const label = (value: LinuxDisplayServer | "x11" | "wayland") =>
		value === "x11" ? t("settings.advanced.displayServerX11") : value === "wayland" ? t("settings.advanced.displayServerWayland") : t("settings.advanced.displayServerAuto");
	const pending = saved != null && saved !== state.startedWith;
	return (
		<SettingsSectionCard title={t("settings.advanced.linuxTitle")}>
			<Field>
				<FieldLabel htmlFor={id}>{t("settings.advanced.displayServer")}</FieldLabel>
				<form.Field name='linuxDisplayServer'>
					{(field) => (
						<SettingsToggleGroup
							id={id}
							value={field.state.value ?? "auto"}
							onValueChange={(value) => {
								if (value === "auto" || value === "x11" || value === "wayland") {
									field.handleChange(value);
								}
							}}
							options={(["auto", "x11", "wayland"] as const).map((value) => ({ value, label: label(value) }))}
						/>
					)}
				</form.Field>
				<p className='text-xs text-muted-foreground'>{t("settings.advanced.displayServerRunning", { server: label(state.running) })}</p>
				{pending ? (
					<div className='flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm'>
						<span className='min-w-0 flex-1'>{t("settings.advanced.displayServerPending", { server: label(saved), running: label(state.running) })}</span>
						<Button type='button' variant='outline' size='sm' loading={restart.isPending} onClick={() => restart.mutate()}>
							{t("settings.advanced.restartNow")}
						</Button>
					</div>
				) : null}
			</Field>
			<AlertDialog open={asking} onOpenChange={setAsking}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t("settings.advanced.restartTitle")}</AlertDialogTitle>
						<AlertDialogDescription>{t("settings.advanced.restartDescription", { server: label(saved ?? "auto") })}</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("settings.advanced.restartLater")}</AlertDialogCancel>
						<AlertDialogAction onClick={() => restart.mutate()}>{t("settings.advanced.restartNow")}</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</SettingsSectionCard>
	);
}

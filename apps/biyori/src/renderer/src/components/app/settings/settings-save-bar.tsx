import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { type FieldErrors, type FieldPath, useFormContext, useFormState, useWatch } from "react-hook-form";
import type { SettingsFormInput, SettingsFormValues } from "@/lib/schemas/app-settings";
import { pickDirtySettings } from "@/lib/settings-dirty";
import { SaveBar } from "@/mainview/components/app/shared/save-bar";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { FieldError } from "@/mainview/components/ui/field";
import { settingsFieldHref, settingsFieldNav } from "@/mainview/lib/settings-nav";
import { trpc } from "@/mainview/trpc";

function firstErrorPath(errors: FieldErrors): string | null {
	for (const [key, value] of Object.entries(errors)) {
		if (!value || key === "root") {
			continue;
		}
		if (typeof value === "object" && "message" in value && value.message && "type" in value) {
			return key;
		}
		if (typeof value === "object") {
			const nested = firstErrorPath(value as FieldErrors);
			if (nested) {
				return `${key}.${nested}`;
			}
		}
	}
	return null;
}

/** Saves the dirty settings; resolves false when validation or the save failed (the save bar shows why). */
export function useSettingsSave(): () => Promise<boolean> {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const saveSettings = trpc.settings.set.useMutation();
	const form = useFormContext<SettingsFormInput, unknown, SettingsFormValues>();
	return () =>
		new Promise<boolean>((resolve) => {
			void form.handleSubmit(
				async (data) => {
					try {
						const nextPatch = pickDirtySettings(data, form.formState.defaultValues ?? {});
						if (Object.keys(nextPatch).length === 0) {
							form.reset(data);
							resolve(true);
							return;
						}
						const saved = await saveSettings.mutateAsync(nextPatch);
						form.reset(saved);
						resolve(true);
					} catch (error) {
						form.setError("root.serverError", {
							message: error instanceof Error ? error.message : t("settings.saveBar.couldNotSaveSettings"),
						});
						resolve(false);
					}
				},
				(submitErrors) => {
					const path = firstErrorPath(submitErrors);
					const rootKey = path?.split(".")[0] ?? "";
					const nav = settingsFieldNav[rootKey] ?? { section: "application" as const };
					void navigate({ to: settingsFieldHref(rootKey) });
					if (path) {
						void form.setFocus(path as FieldPath<SettingsFormInput>);
					}
					form.setError("root.serverError", {
						message: path ? t("settings.saveBar.fixField", { path, section: nav.section }) : t("settings.saveBar.fixInvalid"),
					});
					resolve(false);
				},
			)();
		});
}

export function SettingsSaveBar() {
	const { t } = useTranslation();
	const save = useSettingsSave();
	const form = useFormContext<SettingsFormInput, unknown, SettingsFormValues>();
	const { isSubmitting, errors, defaultValues } = useFormState({
		control: form.control,
	});
	const values = useWatch({ control: form.control });
	const patch = pickDirtySettings(values ?? {}, defaultValues ?? {});
	const changeCount = Object.keys(patch).length;
	const dirty = changeCount > 0;
	const serverError = errors.root?.serverError;
	const open = dirty || Boolean(serverError) || isSubmitting;

	return (
		<SaveBar open={open} variant='float'>
			<Badge variant={serverError ? "destructive" : "secondary"} className='shrink-0'>
				<CircleAlertIcon data-icon='inline-start' />
				{changeCount}
			</Badge>
			<div className='flex min-w-0 flex-1 flex-col gap-0.5'>
				<p className='truncate text-sm font-medium'>{serverError ? t("settings.saveBar.couldNotSave") : t("settings.saveBar.unsaved", { count: changeCount })}</p>
				<FieldError errors={[serverError]} />
			</div>
			<div className='flex shrink-0 items-center gap-2'>
				<Button
					variant='ghost'
					size='sm'
					type='button'
					disabled={isSubmitting}
					onClick={() => {
						form.clearErrors("root.serverError");
						form.reset();
					}}>
					{t("common.discard")}
				</Button>
				<Button
					size='sm'
					type='button'
					loading={isSubmitting}
					disabled={!dirty}
					onClick={() => {
						void save();
					}}>
					{t("common.save")}
				</Button>
			</div>
		</SaveBar>
	);
}

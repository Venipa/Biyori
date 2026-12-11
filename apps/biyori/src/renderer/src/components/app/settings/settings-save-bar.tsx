import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { settingsFormSchema } from "@/lib/schemas/app-settings";
import { pickDirtySettings } from "@/lib/settings-dirty";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SaveBar } from "@/mainview/components/app/shared/save-bar";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { FieldError } from "@/mainview/components/ui/field";
import { settingsFieldHref, settingsFieldNav } from "@/mainview/lib/settings-nav";
import { trpc } from "@/mainview/trpc";

/** Dotted path of the first schema issue (e.g. `libraryFolders.0.path`), in schema order. */
function firstErrorPath(values: unknown): string | null {
	const issue = settingsFormSchema.safeParse(values).error?.issues[0];
	return issue ? issue.path.join(".") : null;
}

/** Saves the dirty settings; resolves false when validation or the save failed (the save bar shows why). */
export function useSettingsSave(): () => Promise<boolean> {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const saveSettings = trpc.settings.set.useMutation();
	const { form, defaultValues, resetTo, setServerError } = useSettingsForm();
	return () =>
		new Promise<boolean>((resolve) => {
			setServerError(null);
			void form
				.handleSubmit({
					onValid: async (data) => {
						try {
							const nextPatch = pickDirtySettings(data, defaultValues);
							if (Object.keys(nextPatch).length === 0) {
								resetTo(data);
								resolve(true);
								return;
							}
							const saved = await saveSettings.mutateAsync(nextPatch);
							resetTo(saved, data);
							resolve(true);
						} catch (error) {
							setServerError(error instanceof Error ? error.message : t("settings.saveBar.couldNotSaveSettings"));
							resolve(false);
						}
					},
					onInvalid: (values) => {
						const path = firstErrorPath(values);
						const rootKey = path?.split(".")[0] ?? "";
						const nav = settingsFieldNav[rootKey] ?? { section: "application" as const };
						void navigate({ to: settingsFieldHref(rootKey) }).then(() => {
							if (path) {
								document.querySelector<HTMLElement>(`[name="${CSS.escape(path)}"]`)?.focus();
							}
						});
						setServerError(path ? t("settings.saveBar.fixField", { path, section: nav.section }) : t("settings.saveBar.fixInvalid"));
						resolve(false);
					},
				})
				.finally(() => {
					resolve(false);
				});
		});
}

export function SettingsSaveBar() {
	const { t } = useTranslation();
	const save = useSettingsSave();
	const { form, defaultValues, serverError, setServerError } = useSettingsForm();
	const isSubmitting = useStore(form.store, (state) => state.isSubmitting);
	const values = useStore(form.store, (state) => state.values);
	const changeCount = Object.keys(pickDirtySettings(values, defaultValues)).length;
	const dirty = changeCount > 0;
	const open = dirty || Boolean(serverError) || isSubmitting;

	return (
		<SaveBar open={open} variant='float'>
			<Badge variant={serverError ? "destructive" : "secondary"} className='shrink-0'>
				<CircleAlertIcon data-icon='inline-start' />
				{changeCount}
			</Badge>
			<div className='flex min-w-0 flex-1 flex-col gap-0.5'>
				<p className='truncate text-sm font-medium'>{serverError ? t("settings.saveBar.couldNotSave") : t("settings.saveBar.unsaved", { count: changeCount })}</p>
				<FieldError errors={serverError ? [{ message: serverError }] : undefined} />
			</div>
			<div className='flex shrink-0 items-center gap-2'>
				<Button
					variant='ghost'
					size='sm'
					type='button'
					disabled={isSubmitting}
					onClick={() => {
						setServerError(null);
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

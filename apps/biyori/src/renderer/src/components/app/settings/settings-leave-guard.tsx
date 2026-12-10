import { useTranslation } from "@biyori/translations/react";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useFormContext, useFormState, useWatch } from "react-hook-form";
import type { SettingsFormInput, SettingsFormValues } from "@/lib/schemas/app-settings";
import { settingsFormIsDirty } from "@/lib/settings-dirty";
import { useSettingsSave } from "@/mainview/components/app/settings/settings-save-bar";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/mainview/components/ui/alert-dialog";
import { Button } from "@/mainview/components/ui/button";

/** Leaving /app/settings with unsaved changes asks Save / Discard / Cancel; moving between settings pages keeps the draft. */
export function SettingsLeaveGuard() {
	const { t } = useTranslation();
	const form = useFormContext<SettingsFormInput, unknown, SettingsFormValues>();
	const { defaultValues } = useFormState({ control: form.control });
	const values = useWatch({ control: form.control });
	const dirty = settingsFormIsDirty(values ?? {}, defaultValues ?? {});
	const save = useSettingsSave();
	const [saving, setSaving] = useState(false);
	const blocker = useBlocker({
		shouldBlockFn: ({ next }) => dirty && !next.pathname.startsWith("/app/settings"),
		enableBeforeUnload: false,
		withResolver: true,
	});
	const open = blocker.status === "blocked";

	return (
		<AlertDialog
			open={open}
			onOpenChange={(next) => {
				if (!next && blocker.status === "blocked" && !saving) {
					blocker.reset();
				}
			}}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{t("settings.close.unsavedTitle")}</AlertDialogTitle>
					<AlertDialogDescription>{t("settings.close.unsavedDescription")}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<Button type='button' variant='outline' disabled={saving} onClick={() => blocker.status === "blocked" && blocker.reset()}>
						{t("common.cancel")}
					</Button>
					<Button
						type='button'
						variant='outline'
						disabled={saving}
						onClick={() => {
							form.clearErrors("root.serverError");
							form.reset();
							if (blocker.status === "blocked") {
								blocker.proceed();
							}
						}}>
						{t("common.discard")}
					</Button>
					<Button
						type='button'
						loading={saving}
						onClick={() => {
							setSaving(true);
							void save().then((ok) => {
								setSaving(false);
								if (blocker.status !== "blocked") {
									return;
								}
								// a failed save stays on settings so the save bar can show the error
								if (ok) {
									blocker.proceed();
								} else {
									blocker.reset();
								}
							});
						}}>
						{t("common.save")}
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

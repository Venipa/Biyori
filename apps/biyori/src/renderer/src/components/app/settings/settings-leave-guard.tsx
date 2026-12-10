import { useTranslation } from "@biyori/translations/react";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useFormContext, useFormState, useWatch } from "react-hook-form";
import type { SettingsFormInput, SettingsFormValues } from "@/lib/schemas/app-settings";
import { settingsFormIsDirty } from "@/lib/settings-dirty";
import { useSettingsSave } from "@/mainview/components/app/settings/settings-save-bar";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/mainview/components/ui/alert-dialog";
import { Button } from "@/mainview/components/ui/button";
import { settingsLeaveBlocked } from "@/mainview/lib/settings-nav";

let closeGuard: ((close: () => void) => void) | null = null;

/** The title bar close goes through here, so unsaved settings get the same Save / Discard / Cancel as leaving the page. */
export function requestWindowClose(close: () => void): void {
	if (closeGuard) {
		closeGuard(close);
		return;
	}
	close();
}

/** Leaving /app/settings or closing the window with unsaved changes asks Save / Discard / Cancel; moving between settings pages keeps the draft. */
export function SettingsLeaveGuard() {
	const { t } = useTranslation();
	const form = useFormContext<SettingsFormInput, unknown, SettingsFormValues>();
	const { defaultValues } = useFormState({ control: form.control });
	const values = useWatch({ control: form.control });
	const dirty = settingsFormIsDirty(values ?? {}, defaultValues ?? {});
	const save = useSettingsSave();
	const [saving, setSaving] = useState(false);
	const [pendingClose, setPendingClose] = useState<(() => void) | null>(null);
	const blocker = useBlocker({
		shouldBlockFn: ({ next }) => settingsLeaveBlocked(dirty, next.pathname),
		enableBeforeUnload: false,
		withResolver: true,
	});

	useEffect(() => {
		if (!dirty) {
			return;
		}
		closeGuard = (close) => setPendingClose(() => close);
		return () => {
			closeGuard = null;
		};
	}, [dirty]);

	const open = blocker.status === "blocked" || pendingClose !== null;

	function cancel(): void {
		setPendingClose(null);
		if (blocker.status === "blocked") {
			blocker.reset();
		}
	}

	function leave(): void {
		const close = pendingClose;
		setPendingClose(null);
		if (close) {
			close();
		} else if (blocker.status === "blocked") {
			blocker.proceed();
		}
	}

	return (
		<AlertDialog
			open={open}
			onOpenChange={(next) => {
				if (!next && !saving) {
					cancel();
				}
			}}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{t("settings.close.unsavedTitle")}</AlertDialogTitle>
					<AlertDialogDescription>{t("settings.close.unsavedDescription")}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<Button type='button' variant='outline' disabled={saving} onClick={cancel}>
						{t("common.cancel")}
					</Button>
					<Button
						type='button'
						variant='outline'
						disabled={saving}
						onClick={() => {
							form.clearErrors("root.serverError");
							form.reset();
							leave();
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
								// a failed save stays on settings so the save bar can show the error
								if (ok) {
									leave();
								} else {
									cancel();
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

import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useBlocker } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { settingsFormIsDirty } from "@/lib/settings-dirty";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { useSettingsSave } from "@/mainview/components/app/settings/settings-save-bar";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/mainview/components/ui/alert-dialog";
import { Button } from "@/mainview/components/ui/button";
import { guardAnimeInfoLeave } from "@/mainview/lib/anime-info-nav";
import { settingsLeaveBlocked } from "@/mainview/lib/settings-nav";
import { holdUnsaved } from "@/mainview/lib/unsaved-forms";

let closeGuard: ((close: () => void) => void) | null = null;

/** Quitting, restarting and reloading go through here, so unsaved forms get the same Save / Discard / Cancel as leaving the page. */
export function askOpenForms(close: () => void): void {
	// both can hold edits (a title page over settings): settings asks first, then the title page
	if (closeGuard) {
		closeGuard(() => guardAnimeInfoLeave(close));
		return;
	}
	guardAnimeInfoLeave(close);
}

/** Leaving /app/settings or closing the window with unsaved changes asks Save / Discard / Cancel; moving between settings pages keeps the draft. */
export function SettingsLeaveGuard() {
	const { t } = useTranslation();
	const { form, defaultValues, setServerError } = useSettingsForm();
	const dirty = useStore(form.store, (state) => settingsFormIsDirty(state.values, defaultValues));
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
		const release = holdUnsaved();
		closeGuard = (close) => setPendingClose(() => close);
		return () => {
			release();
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
							setServerError(null);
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

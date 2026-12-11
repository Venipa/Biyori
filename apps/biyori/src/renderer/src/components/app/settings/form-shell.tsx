import { useStore } from "@tanstack/react-form";
import { Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import type { SettingsFormInput, SettingsFormValues } from "@/lib/schemas/app-settings";
import { SettingsChrome } from "@/mainview/components/app/settings/chrome";
import { SettingsFormContext, useSettingsFormApi } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsLeaveGuard } from "@/mainview/components/app/settings/settings-leave-guard";
import { SettingsSaveBar } from "@/mainview/components/app/settings/settings-save-bar";
import { applyAppFont, applyAppFontSize } from "@/mainview/lib/app-font";

export function SettingsForm({ defaultValues: initialValues }: { defaultValues: SettingsFormInput | SettingsFormValues }) {
	// held in state: useForm re-applies its options every render, so a prop/literal would undo reset(saved)
	const [defaultValues, setDefaultValues] = useState<SettingsFormInput>(initialValues);
	const [serverError, setServerError] = useState<string | null>(null);
	const form = useSettingsFormApi(defaultValues);
	const uiFont = useStore(form.store, (state) => state.values.uiFont) ?? "";
	const savedUiFont = defaultValues.uiFont ?? "";
	// live preview of an unsaved font; Discard/Undo reset the value, leaving settings restores the saved one
	useEffect(() => {
		applyAppFont(uiFont);
		return () => {
			applyAppFont(savedUiFont);
		};
	}, [uiFont, savedUiFont]);
	const uiFontSize = Number(useStore(form.store, (state) => state.values.uiFontSize) ?? 1);
	const savedUiFontSize = Number(defaultValues.uiFontSize ?? 1);
	useEffect(() => {
		applyAppFontSize(uiFontSize);
		return () => {
			applyAppFontSize(savedUiFontSize);
		};
	}, [uiFontSize, savedUiFontSize]);
	const uiZoom = Number(useStore(form.store, (state) => state.values.uiZoom) ?? 100);
	const savedUiZoom = Number(defaultValues.uiZoom ?? 100);
	// zoom lives on the window (main process): preview it there, null drops the preview and returns to the saved zoom
	useEffect(() => {
		void desktopRpc.request.previewZoom({ percent: uiZoom === savedUiZoom ? null : uiZoom });
		return () => {
			void desktopRpc.request.previewZoom({ percent: null });
		};
	}, [uiZoom, savedUiZoom]);

	return (
		<SettingsFormContext
			value={{
				form,
				defaultValues,
				resetTo: (values, sent) => {
					setDefaultValues(values);
					// keep fields edited while the save was in flight; they stay dirty against the new baseline
					const current = form.state.values as Record<string, unknown>;
					const sentValues = (sent ?? {}) as Record<string, unknown>;
					const edited = Object.keys(sentValues).filter((key) => !Object.is(current[key], sentValues[key]));
					form.reset({ ...values, ...Object.fromEntries(edited.map((key) => [key, current[key]])) } as SettingsFormInput);
				},
				serverError,
				setServerError,
			}}>
			<SettingsChrome
				overlay={
					<>
						<SettingsSaveBar />
						<SettingsLeaveGuard />
					</>
				}>
				<Outlet />
			</SettingsChrome>
		</SettingsFormContext>
	);
}

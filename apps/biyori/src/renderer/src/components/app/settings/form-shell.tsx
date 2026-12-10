import { Outlet } from "@tanstack/react-router";
import { useState } from "react";
import type { SettingsFormInput, SettingsFormValues } from "@/lib/schemas/app-settings";
import { SettingsChrome } from "@/mainview/components/app/settings/chrome";
import { SettingsFormContext, useSettingsFormApi } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsLeaveGuard } from "@/mainview/components/app/settings/settings-leave-guard";
import { SettingsSaveBar } from "@/mainview/components/app/settings/settings-save-bar";

export function SettingsForm({ defaultValues: initialValues }: { defaultValues: SettingsFormInput | SettingsFormValues }) {
	// held in state: useForm re-applies its options every render, so a prop/literal would undo reset(saved)
	const [defaultValues, setDefaultValues] = useState<SettingsFormInput>(initialValues);
	const [serverError, setServerError] = useState<string | null>(null);
	const form = useSettingsFormApi(defaultValues);

	return (
		<SettingsFormContext
			value={{
				form,
				defaultValues,
				resetTo: (values) => {
					setDefaultValues(values);
					form.reset(values);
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

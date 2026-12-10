import { useStore } from "@tanstack/react-form";
import { type SettingsFieldName, useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { FieldError } from "@/mainview/components/ui/field";

export function SettingsFieldError({ name }: { name: SettingsFieldName }) {
	const { form } = useSettingsForm();
	const errors = useStore(form.store, (state) => state.fieldMeta[name]?.errors) as Array<{ message?: string }> | undefined;
	return <FieldError errors={errors} />;
}

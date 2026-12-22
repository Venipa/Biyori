import { useId } from "react";
import type { SettingsFormInput } from "@/lib/schemas/app-settings";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Field, FieldLabel } from "@/mainview/components/ui/field";

export type BooleanSetting = { [K in keyof SettingsFormInput]-?: NonNullable<SettingsFormInput[K]> extends boolean ? K : never }[keyof SettingsFormInput];

export function SettingsCheckbox({ name, label }: { name: BooleanSetting; label: string }) {
	const id = useId();
	const { form } = useSettingsForm();
	return (
		<form.Field name={name}>
			{(field) => (
				<Field orientation='horizontal'>
					<Checkbox
						id={id}
						checked={Boolean(field.state.value)}
						onCheckedChange={(checked) => {
							field.handleChange(checked === true);
						}}
					/>
					<FieldLabel htmlFor={id} className='font-normal'>
						{label}
					</FieldLabel>
				</Field>
			)}
		</form.Field>
	);
}

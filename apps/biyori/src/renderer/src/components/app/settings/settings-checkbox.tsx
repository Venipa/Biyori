import type { SettingsFormInput } from "@/lib/schemas/app-settings";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Field, FieldLabel } from "@/mainview/components/ui/field";

type BooleanSetting = { [K in keyof SettingsFormInput]-?: NonNullable<SettingsFormInput[K]> extends boolean ? K : never }[keyof SettingsFormInput];

export function SettingsCheckbox({ name, id, label, disabled }: { name: BooleanSetting; id: string; label: string; disabled?: boolean }) {
	const { form } = useSettingsForm();
	return (
		<form.Field name={name}>
			{(field) => (
				<Field orientation='horizontal' data-disabled={disabled || undefined}>
					<Checkbox
						id={id}
						disabled={disabled}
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

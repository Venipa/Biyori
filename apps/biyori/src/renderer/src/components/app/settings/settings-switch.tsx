import { type ReactNode, useId } from "react";
import type { BooleanSetting } from "@/mainview/components/app/settings/settings-checkbox";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Switch } from "@/mainview/components/ui/switch";

/** A feature toggle: name, one line on what it does, switch on the right. `children` are its own options, shown only while it is on. */
export function SettingsSwitch({ name, label, description, children }: { name: BooleanSetting; label: string; description?: string; children?: ReactNode }) {
	const id = useId();
	const { form } = useSettingsForm();
	return (
		<form.Field name={name}>
			{(field) => (
				<div className='flex flex-col gap-3'>
					<Field orientation='horizontal' className='justify-between gap-4'>
						<FieldContent>
							<FieldLabel htmlFor={id}>{label}</FieldLabel>
							{description ? (
								<FieldDescription id={`${id}-description`} className='mt-0 text-xs'>
									{description}
								</FieldDescription>
							) : null}
						</FieldContent>
						<Switch
							id={id}
							aria-describedby={description ? `${id}-description` : undefined}
							checked={Boolean(field.state.value)}
							onCheckedChange={(checked) => field.handleChange(checked)}
						/>
					</Field>
					{children && field.state.value ? <div className='ml-0.5 flex flex-col gap-4 border-l pl-4'>{children}</div> : null}
				</div>
			)}
		</form.Field>
	);
}

/** The switch of a whole card, for `SettingsSectionCard`'s `action`. */
export function SettingsCardSwitch({ name, label }: { name: BooleanSetting; label: string }) {
	const { form } = useSettingsForm();
	return (
		<form.Field name={name}>{(field) => <Switch aria-label={label} checked={Boolean(field.state.value)} onCheckedChange={(checked) => field.handleChange(checked)} />}</form.Field>
	);
}

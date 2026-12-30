import { useId } from "react";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/mainview/components/ui/field";

/** Checked items are shown; the setting stores the unchecked ones, so an item a later version adds starts out visible. */
export function SettingsShownItems({ name, label, items }: { name: "hiddenSidebarPages"; label: string; items: readonly { id: string; label: string }[] }) {
	const id = useId();
	const { form } = useSettingsForm();
	return (
		<form.Field name={name}>
			{(field) => {
				const hidden = field.state.value ?? [];
				return (
					<FieldSet className='gap-3'>
						<FieldLegend variant='label'>{label}</FieldLegend>
						<div className='grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3'>
							{items.map((item) => (
								<Field key={item.id} orientation='horizontal'>
									<Checkbox
										id={`${id}-${item.id}`}
										checked={!hidden.includes(item.id)}
										onCheckedChange={(checked) => field.handleChange(checked === true ? hidden.filter((entry) => entry !== item.id) : [...hidden, item.id].toSorted())}
									/>
									<FieldLabel htmlFor={`${id}-${item.id}`} className='font-normal'>
										{item.label}
									</FieldLabel>
								</Field>
							))}
						</div>
					</FieldSet>
				);
			}}
		</form.Field>
	);
}

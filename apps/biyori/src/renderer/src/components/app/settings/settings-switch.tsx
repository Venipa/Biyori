import { type ReactNode, useId } from "react";
import type { BooleanSetting } from "@/mainview/components/app/settings/settings-checkbox";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { CardDescription, CardTitle } from "@/mainview/components/ui/card";
import { Field, FieldContent, FieldDescription, FieldTitle } from "@/mainview/components/ui/field";
import { Label } from "@/mainview/components/ui/label";
import { Switch } from "@/mainview/components/ui/switch";
import { cn } from "@/mainview/lib/utils";

type SwitchRowProps = { name: BooleanSetting; label: string; badge?: ReactNode; description?: string; disabled?: boolean; card?: boolean };

/** The whole row is the button. It is wider than its content, so text and switch stay on the card's edges. */
function SwitchRow({ name, label, badge, description, disabled, card }: SwitchRowProps) {
	const id = useId();
	const { form } = useSettingsForm();
	const Title = card ? CardTitle : FieldTitle;
	const Description = card ? CardDescription : FieldDescription;
	return (
		<form.Field name={name}>
			{(field) => (
				<Label className='-mx-2.5 -my-2 block rounded-md px-2.5 py-2 transition-[background-color,box-shadow] duration-150 hover:bg-muted/60 active:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-data-disabled:pointer-events-none has-data-disabled:opacity-50'>
					<Field orientation='horizontal' className='justify-between gap-4'>
						<FieldContent className={card ? "gap-1" : undefined}>
							<Title className={cn("flex items-center gap-2", !card && "leading-snug")}>
								<span id={`${id}-label`}>{label}</span>
								{badge}
							</Title>
							{description ? (
								<Description id={`${id}-description`} className={card ? undefined : "mt-0 text-xs"}>
									{description}
								</Description>
							) : null}
						</FieldContent>
						<Switch
							className='focus-visible:ring-0'
							aria-labelledby={`${id}-label`}
							aria-describedby={description ? `${id}-description` : undefined}
							disabled={disabled}
							checked={Boolean(field.state.value)}
							onCheckedChange={(checked) => field.handleChange(checked)}
						/>
					</Field>
				</Label>
			)}
		</form.Field>
	);
}

/** A feature toggle: name, one line on what it does, switch on the right. `children` are its own options, shown only while it is on. */
export function SettingsSwitch({ children, ...row }: Omit<SwitchRowProps, "badge" | "card"> & { children?: ReactNode }) {
	const { form } = useSettingsForm();
	return (
		<div className='flex flex-col gap-5'>
			<SwitchRow {...row} />
			{children ? (
				<form.Field name={row.name}>{(field) => (field.state.value ? <div className='ml-0.5 flex flex-col gap-5 border-l pl-4'>{children}</div> : null)}</form.Field>
			) : null}
		</div>
	);
}

/** The header of a card that is switched on and off as a whole, see `SettingsSectionCard`'s `toggle`. */
export function SettingsCardSwitch(props: Omit<SwitchRowProps, "card">) {
	return <SwitchRow {...props} card />;
}

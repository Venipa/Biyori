import { useTranslation } from "@biyori/translations/react";
import { ArrowDownIcon, ArrowUpIcon, GripVerticalIcon } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useId } from "react";
import { orderTitleSections, storedTitleSectionOrder, type TitleSectionId } from "@/lib/title-sections";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/mainview/components/ui/field";

/** The title page's sections: drag or use the arrows to reorder, uncheck to hide. "My entry" can only move. */
export function SettingsTitleSections() {
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const labels: Record<TitleSectionId, string> = {
		entry: t("anime.myEntry"),
		recommended: t("community.recommended"),
		following: t("community.following"),
		episodes: t("anime.episodes"),
		cast: t("community.cast"),
		staff: t("community.staff"),
		stats: t("community.stats"),
		reviews: t("community.reviews"),
		threads: t("community.threads"),
		related: t("anime.related"),
		matching: t("anime.matching"),
	};
	return (
		<FieldSet className='gap-3'>
			<FieldLegend variant='label'>{t("settings.application.visibleTitleSections")}</FieldLegend>
			<FieldDescription className='text-xs'>{t("settings.application.visibleTitleSectionsHint")}</FieldDescription>
			<form.Field name='titleSectionOrder'>
				{(orderField) => {
					const order = orderTitleSections(orderField.state.value ?? []);
					const setOrder = (next: TitleSectionId[]) => orderField.handleChange(storedTitleSectionOrder(next));
					const move = (index: number, by: -1 | 1) => {
						const next = [...order];
						next.splice(index + by, 0, ...next.splice(index, 1));
						setOrder(next);
					};
					return (
						<>
							<form.Field name='hiddenTitleSections'>
								{(hiddenField) => {
									const hidden = hiddenField.state.value ?? [];
									return (
										<Reorder.Group axis='y' values={order} onReorder={setOrder} className='flex max-w-md flex-col gap-px'>
											{order.map((id, index) => (
												<SectionRow
													key={id}
													id={id}
													label={labels[id]}
													shown={!hidden.includes(id)}
													onShownChange={
														id === "entry" ? undefined : (shown) => hiddenField.handleChange(shown ? hidden.filter((entry) => entry !== id) : [...hidden, id].toSorted())
													}
													onUp={index > 0 ? () => move(index, -1) : undefined}
													onDown={index < order.length - 1 ? () => move(index, 1) : undefined}
												/>
											))}
										</Reorder.Group>
									);
								}}
							</form.Field>
							<Button
								type='button'
								variant='outline'
								size='sm'
								className='self-start'
								disabled={storedTitleSectionOrder(order).length === 0}
								onClick={() => orderField.handleChange([])}>
								{t("settings.application.resetSectionOrder")}
							</Button>
						</>
					);
				}}
			</form.Field>
		</FieldSet>
	);
}

function SectionRow({
	id,
	label,
	shown,
	onShownChange,
	onUp,
	onDown,
}: {
	id: TitleSectionId;
	label: string;
	shown: boolean;
	/** missing: this section always shows */
	onShownChange?: (shown: boolean) => void;
	onUp?: () => void;
	onDown?: () => void;
}) {
	const { t } = useTranslation();
	const checkboxId = useId();
	const drag = useDragControls();
	return (
		<Reorder.Item value={id} dragListener={false} dragControls={drag} className='relative flex h-9 items-center gap-2.5 rounded-md bg-card px-1.5 hover:bg-muted'>
			{/* pointer only: the arrow buttons do the same from the keyboard */}
			<span
				aria-hidden
				className='flex h-full cursor-grab touch-none items-center text-muted-foreground active:cursor-grabbing'
				onPointerDown={(event) => {
					event.preventDefault();
					drag.start(event);
				}}>
				<GripVerticalIcon className='size-4' />
			</span>
			<Checkbox id={checkboxId} className='data-disabled:opacity-50' checked={shown} disabled={!onShownChange} onCheckedChange={(checked) => onShownChange?.(checked === true)} />
			<FieldLabel htmlFor={checkboxId} className='flex-1 font-normal'>
				{label}
			</FieldLabel>
			<Button type='button' variant='ghost' size='icon-sm' disabled={!onUp} aria-label={t("settings.application.moveSectionUp", { name: label })} onClick={onUp}>
				<ArrowUpIcon />
			</Button>
			<Button type='button' variant='ghost' size='icon-sm' disabled={!onDown} aria-label={t("settings.application.moveSectionDown", { name: label })} onClick={onDown}>
				<ArrowDownIcon />
			</Button>
		</Reorder.Item>
	);
}

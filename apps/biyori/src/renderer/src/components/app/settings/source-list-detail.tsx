import { useTranslation } from "@biyori/translations/react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { foldText } from "@/lib/title-search";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { cn } from "@/mainview/lib/utils";

export type SourceRow = { id: string; label: string /** true: connected, false: has a connection but none found */; dot?: boolean };
export type SourceGroup = {
	key: string;
	label: string;
	badge?: ReactNode;
	rows: SourceRow[] /** the group your own entries go in; it keeps its Add button while filtering */;
	custom?: boolean;
};
export type EntryDraft = { name: string; value: string };

/** Sources card body: checkable list with a filter and groups on the left, the shown entry's details on the right. */
export function SourceListDetail({
	groups,
	selected,
	disabled,
	allOn,
	onAll,
	onToggle,
	shown,
	onShow,
	filterLabel,
	addId,
	addLabel,
	canAdd,
	children,
}: {
	groups: SourceGroup[];
	selected: ReadonlySet<string>;
	disabled: boolean;
	allOn: boolean;
	onAll: (on: boolean) => void;
	onToggle: (id: string, on: boolean) => void;
	shown: string;
	onShow: (id: string) => void;
	filterLabel: string;
	addId: string;
	addLabel: string;
	canAdd: boolean;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const allId = useId();
	const [filter, setFilter] = useState("");
	const needle = foldText(filter);
	const visible = groups
		.map((group) => ({ ...group, rows: needle ? group.rows.filter((row) => foldText(row.label).includes(needle)) : group.rows }))
		.filter((group) => group.rows.length > 0 || group.custom);
	const none = needle !== "" && visible.every((group) => group.rows.length === 0);
	return (
		<div className='grid h-104 grid-cols-[13rem_1fr] overflow-hidden rounded-md border' data-disabled={disabled || undefined}>
			<div className='flex min-h-0 flex-col border-r'>
				<div className='flex flex-col gap-2 border-b p-2'>
					<Input className='h-7 text-xs' placeholder={filterLabel} aria-label={filterLabel} value={filter} onChange={(event) => setFilter(event.target.value)} />
					<Field orientation='horizontal' className='px-1.5'>
						<Checkbox id={allId} disabled={disabled} checked={allOn} onCheckedChange={(checked) => onAll(checked === true)} />
						<FieldLabel htmlFor={allId} className='font-normal'>
							{t("settings.recognition.selectAll")}
						</FieldLabel>
					</Field>
				</div>
				<ScrollArea className='min-h-0 flex-1'>
					<div className='flex flex-col gap-0.5 p-1.5'>
						{none ? <p className='px-1.5 py-2 text-xs text-muted-foreground'>{t("settings.recognition.noMatches")}</p> : null}
						{visible.map((group) => (
							<section key={group.key} className='flex flex-col gap-0.5' aria-label={group.label}>
								<h4 className='flex items-center justify-between px-1.5 pt-2 pb-0.5 text-xs font-medium text-muted-foreground'>
									{group.label}
									{group.badge}
								</h4>
								<ul className='flex flex-col gap-0.5'>
									{group.rows.map((row) => (
										<li key={row.id} className={cn("flex items-center gap-2 rounded-md pl-1.5 hover:bg-muted/50", shown === row.id && "bg-muted hover:bg-muted")}>
											<Checkbox disabled={disabled} aria-label={row.label} checked={selected.has(row.id)} onCheckedChange={(checked) => onToggle(row.id, checked === true)} />
											<button
												type='button'
												aria-current={shown === row.id || undefined}
												className='flex min-w-0 flex-1 items-center gap-2 py-1 pr-2 text-left text-sm outline-none focus-visible:underline'
												onClick={() => onShow(row.id)}>
												<span className='truncate'>{row.label}</span>
												{row.dot != null ? <span aria-hidden className={cn("ml-auto size-1.5 shrink-0 rounded-full", row.dot ? "bg-success" : "bg-muted-foreground/60")} /> : null}
											</button>
										</li>
									))}
								</ul>
								{group.custom && canAdd ? (
									<Button
										type='button'
										variant='ghost'
										size='sm'
										className={cn("justify-start text-muted-foreground", shown === addId && "bg-muted text-foreground")}
										disabled={disabled}
										onClick={() => onShow(addId)}>
										<PlusIcon />
										{addLabel}
									</Button>
								) : null}
							</section>
						))}
					</div>
				</ScrollArea>
			</div>
			<ScrollArea className='min-h-0'>{children}</ScrollArea>
		</div>
	);
}

/** Right pane for adding or editing your own entry: labelled fields, help, Cancel and Add/Save in a footer. */
export function CustomEntryPane({
	title,
	hint,
	valueLabel,
	valuePlaceholder,
	valueHint,
	note,
	choose,
	initial,
	submitLabel,
	clean,
	check,
	onSubmit,
	onCancel,
	onRemove,
}: {
	title: string;
	hint: string;
	valueLabel: string;
	valuePlaceholder: string;
	/** shown under the value when it is empty */
	valueHint?: string;
	note?: (draft: EntryDraft) => ReactNode;
	/** fills the value from a file dialog */
	choose?: () => Promise<string | null>;
	initial: EntryDraft;
	submitLabel: string;
	clean: (value: string) => string;
	check: (draft: EntryDraft) => string | null;
	onSubmit: (draft: EntryDraft) => void;
	onCancel: () => void;
	onRemove?: () => void;
}) {
	const { t } = useTranslation();
	const nameId = useId();
	const valueId = useId();
	const [draft, setDraft] = useState(initial);
	const [error, setError] = useState<string | null>(null);
	const value = clean(draft.value);
	const submit = () => {
		const name = draft.name.trim();
		const problem = name ? check({ name, value }) : t("settings.recognition.entryNameRequired");
		if (problem) {
			setError(problem);
			return;
		}
		onSubmit({ name, value });
	};
	// Enter must not submit the whole settings form; Escape leaves only this form.
	const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Enter") {
			event.preventDefault();
			submit();
		} else if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			onCancel();
		}
	};
	const edit = (next: EntryDraft) => {
		setDraft(next);
		setError(null);
	};
	return (
		<div className='flex flex-col gap-3 p-4'>
			<div className='flex items-center gap-2'>
				<span className='min-w-0 truncate text-sm font-medium'>{title}</span>
				<ExperimentalBadge hint={hint} />
				{onRemove ? (
					<Button type='button' variant='ghost' size='sm' className='ml-auto text-muted-foreground' onClick={onRemove}>
						<Trash2Icon />
						{t("settings.recognition.removeEntry", { name: initial.name })}
					</Button>
				) : null}
			</div>
			<p className='text-xs text-muted-foreground'>{hint}</p>
			<Field>
				<FieldLabel htmlFor={nameId} className='text-xs'>
					{t("settings.recognition.entryName")}
				</FieldLabel>
				<Input
					id={nameId}
					autoFocus={!onRemove}
					maxLength={60}
					value={draft.name}
					aria-invalid={error ? true : undefined}
					onChange={(event) => edit({ ...draft, name: event.target.value })}
					onKeyDown={onKeyDown}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={valueId} className='text-xs'>
					{valueLabel}
				</FieldLabel>
				<div className='flex gap-2'>
					<Input
						id={valueId}
						className='flex-1'
						maxLength={200}
						placeholder={valuePlaceholder}
						value={draft.value}
						onChange={(event) => edit({ ...draft, value: event.target.value })}
						onKeyDown={onKeyDown}
					/>
					{choose ? (
						<Button
							type='button'
							variant='outline'
							onClick={() => {
								void choose().then((path) => {
									if (path) {
										edit({ ...draft, value: path });
									}
								});
							}}>
							{t("settings.recognition.chooseProgram")}
						</Button>
					) : null}
				</div>
				{value ? (
					value !== draft.value.trim() ? (
						<FieldDescription>{t("settings.recognition.entrySavedAs", { value })}</FieldDescription>
					) : null
				) : valueHint ? (
					<FieldDescription>{valueHint}</FieldDescription>
				) : null}
			</Field>
			{error ? <p className='text-xs text-destructive'>{error}</p> : null}
			{note ? <div className='rounded-md border px-3 py-2 text-xs text-muted-foreground'>{note({ name: draft.name.trim(), value })}</div> : null}
			<div className='flex justify-end gap-2 border-t pt-3'>
				<Button type='button' variant='ghost' size='sm' onClick={onCancel}>
					{t("common.cancel")}
				</Button>
				<Button type='button' size='sm' onClick={submit}>
					{submitLabel}
				</Button>
			</div>
		</div>
	);
}

export function ExperimentalBadge({ hint }: { hint: string }) {
	const { t } = useTranslation();
	return (
		<Badge variant='outline' size='sm' className='h-3.5 px-1 text-[0.625rem] leading-none border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400' title={hint}>
			{t("settings.recognition.experimental")}
		</Badge>
	);
}

/** Read-only values (program names, title text, addresses) as small mono chips. */
export function Chips({ values }: { values: readonly string[] }) {
	return (
		<div className='flex flex-wrap gap-1'>
			{values.map((value) => (
				<code key={value} className='rounded border px-1.5 py-0.5 font-mono text-[0.6875rem] break-all text-muted-foreground'>
					{value}
				</code>
			))}
		</div>
	);
}

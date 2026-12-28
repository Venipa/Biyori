import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { type ColumnDef, flexRender, getCoreRowModel } from "@tanstack/react-table";
import { FolderIcon, FolderPlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";
import { folderDisplayName } from "@/lib/folder-path";
import { CONTINUE_WATCHING_STALE_DAYS } from "@/lib/schemas/app-settings";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { SettingsSwitch } from "@/mainview/components/app/settings/settings-switch";
import { Button } from "@/mainview/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/mainview/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/mainview/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/mainview/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/mainview/components/ui/table";
import { Textarea } from "@/mainview/components/ui/textarea";
import { useAppTable } from "@/mainview/lib/app-table";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { folderPathExists, pickLibraryFolderPath } from "@/mainview/lib/library-folder";

type LibraryFolderRow = {
	path: string;
};

const libraryFolderRowModel = getCoreRowModel<LibraryFolderRow>();

function LibraryFoldersField() {
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const rows = useStore(form.store, (state) => state.values.libraryFolders) as LibraryFolderRow[];

	const columns: ColumnDef<LibraryFolderRow>[] = [
		{
			id: "name",
			accessorFn: (row) => folderDisplayName(row.path),
			header: t("settings.library.folder"),
			cell: ({ getValue }) => (
				<span className='flex min-w-0 items-center gap-2'>
					<FolderIcon />
					<span className='truncate font-medium'>{String(getValue())}</span>
				</span>
			),
		},
		{
			accessorKey: "path",
			header: t("settings.library.path"),
			meta: { className: "w-full max-w-0" },
			cell: ({ getValue }) => <span className='block truncate text-muted-foreground'>{String(getValue())}</span>,
		},
		{
			id: "remove",
			header: () => <span className='sr-only'>{t("common.remove")}</span>,
			meta: { className: "w-10" },
			cell: ({ row }) => (
				<Button
					type='button'
					variant='ghost'
					size='icon-xs'
					aria-label={t("settings.library.removeFolder", { name: folderDisplayName(row.original.path) })}
					className='opacity-50 group-hover:opacity-100'
					onClick={() => {
						void form.removeFieldValue("libraryFolders", row.index);
					}}>
					<Trash2Icon />
				</Button>
			),
		},
	];

	const table = useAppTable({
		data: rows,
		columns,
		getCoreRowModel: libraryFolderRowModel,
		getRowId: (row, index) => `${index}:${row.path}`,
		enableSorting: false,
	});

	function addFolder(path: string): void {
		if (folderPathExists(rows, path)) {
			return;
		}
		form.pushFieldValue("libraryFolders", { path });
	}

	return (
		<>
			<Field>
				{rows.length === 0 ? (
					<Empty className='min-h-32 border border-dashed'>
						<EmptyHeader>
							<EmptyMedia variant='icon'>
								<FolderIcon />
							</EmptyMedia>
							<EmptyTitle>{t("settings.library.emptyTitle")}</EmptyTitle>
							<EmptyDescription>{t("settings.library.emptyDescription")}</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<Table containerClassName='rounded-lg border'>
						<TableHeader>
							{table.getHeaderGroups().map((headerGroup) => (
								<TableRow key={headerGroup.id} className='hover:bg-transparent'>
									{headerGroup.headers.map((header) => (
										<TableHead key={header.id} className={header.column.columnDef.meta?.className}>
											{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
										</TableHead>
									))}
								</TableRow>
							))}
						</TableHeader>
						<TableBody>
							{table.getRowModel().rows.map((row) => (
								<TableRow key={row.id}>
									{row.getVisibleCells().map((cell) => (
										<TableCell key={cell.id} className={cell.column.columnDef.meta?.className}>
											{flexRender(cell.column.columnDef.cell, cell.getContext())}
										</TableCell>
									))}
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</Field>
			<SettingsFieldError name='libraryFolders' />
			<Field>
				<Button
					type='button'
					variant='outline'
					onClick={() => {
						void pickLibraryFolderPath().then((path) => {
							if (path) {
								addFolder(path);
							}
						});
					}}>
					<FolderPlusIcon data-icon='inline-start' />
					{t("settings.library.addFolder")}
				</Button>
			</Field>
		</>
	);
}

export function LibraryPanel() {
	const { t } = useTranslation();
	const staleOptions = CONTINUE_WATCHING_STALE_DAYS.map((day) => ({
		value: String(day),
		label: t("settings.library.staleDays", { count: day }),
	}));
	const staleItems = Object.fromEntries(staleOptions.map((option) => [option.value, option.label]));
	const intervalId = useId();
	const staleDaysId = useId();
	const patternsId = useId();
	const { form } = useSettingsForm();

	return (
		<>
			<SettingsSectionCard title={t("settings.library.foldersTitle")} description={t("settings.library.foldersDescription")}>
				<LibraryFoldersField />
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.library.ignoreTitle")} description={t("settings.library.ignoreDescription")}>
				<Field>
					<FieldLabel htmlFor={patternsId} className='sr-only'>
						{t("settings.library.ignoreTitle")}
					</FieldLabel>
					<form.Field name='ignoredFilePatterns'>
						{(field) => <Textarea id={patternsId} className='max-h-80 min-h-24 font-mono text-xs' spellCheck={false} placeholder={"Extras/\n*NCOP*"} {...textInputProps(field)} />}
					</form.Field>
					<FieldDescription>{t("settings.library.ignoreHint")}</FieldDescription>
					<SettingsFieldError name='ignoredFilePatterns' />
				</Field>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.library.monitorTitle")} description={t("settings.library.monitorDescription")}>
				<SettingsSwitch name='realtimeMonitor' label={t("settings.library.detectNew")} />
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.library.scanTitle")} description={t("settings.library.scanDescription")}>
				<SettingsSwitch name='episodeScanEnabled' label={t("settings.library.scanMissing")}>
					<Field>
						<FieldLabel htmlFor={intervalId}>{t("settings.library.interval")}</FieldLabel>
						<InputGroup className='w-40'>
							<form.Field name='episodeScanIntervalMinutes'>
								{(field) => <InputGroupInput id={intervalId} type='number' min={5} max={1440} {...numberInputProps(field)} />}
							</form.Field>
							<InputGroupAddon align='inline-end'>
								<InputGroupText>{t("settings.library.minutes")}</InputGroupText>
							</InputGroupAddon>
						</InputGroup>
						<SettingsFieldError name='episodeScanIntervalMinutes' />
					</Field>
				</SettingsSwitch>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.library.continueTitle")} description={t("settings.library.continueDescription")}>
				<form.Field name='continueWatchingStaleDays'>
					{(field) => (
						<Field data-invalid={!field.state.meta.isValid || undefined}>
							<FieldLabel htmlFor={staleDaysId}>{t("settings.library.age")}</FieldLabel>
							<InputGroup className='w-40'>
								<InputGroupInput
									id={staleDaysId}
									type='number'
									min={1}
									max={365}
									name={field.name}
									value={typeof field.state.value === "number" && Number.isFinite(field.state.value) ? field.state.value : ""}
									aria-invalid={!field.state.meta.isValid}
									onBlur={field.handleBlur}
									onChange={(event) => {
										const next = event.target.valueAsNumber;
										field.handleChange(Number.isFinite(next) ? next : event.target.value);
									}}
								/>
								<InputGroupAddon align='inline-end' className='pr-1'>
									<Select
										items={staleItems}
										value={CONTINUE_WATCHING_STALE_DAYS.some((day) => day === field.state.value) ? String(field.state.value) : null}
										onValueChange={(next) => {
											if (typeof next === "string") {
												field.handleChange(Number(next));
											}
										}}>
										<SelectTrigger
											size='sm'
											aria-label={t("settings.library.dayPresets")}
											className='h-6 gap-1 border-0 bg-transparent px-1.5 text-muted-foreground shadow-none hover:bg-transparent focus-visible:ring-0 dark:bg-transparent dark:hover:bg-transparent'>
											<SelectValue>{t("settings.library.days")}</SelectValue>
										</SelectTrigger>
										<SelectContent align='end' alignItemWithTrigger={false}>
											<SelectGroup>
												{staleOptions.map((option) => (
													<SelectItem key={option.value} value={option.value}>
														{option.label}
													</SelectItem>
												))}
											</SelectGroup>
										</SelectContent>
									</Select>
								</InputGroupAddon>
							</InputGroup>
							<FieldError errors={field.state.meta.errors} />
						</Field>
					)}
				</form.Field>
				<SettingsSwitch name='continueWatchingPlanned' label={t("settings.library.showPlanned")} description={t("settings.library.showPlannedHint")} />
			</SettingsSectionCard>
		</>
	);
}

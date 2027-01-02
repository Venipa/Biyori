import { useTranslation } from "@biyori/translations/react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowUpDownIcon, ChevronDownIcon, ChevronLeftIcon, EllipsisIcon, FilmIcon, FolderIcon, FolderSearchIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { fileSearchText, releaseSearchText } from "@/lib/file-matches";
import { folderDisplayName, topSubfolder } from "@/lib/folder-path";
import { LIBRARY_KINDS, type LibraryKind } from "@/lib/library-kind";
import { compareLibraryRows, type LibraryFileRow, type RootFolderRow } from "@/lib/library-summary";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { ListPicker } from "@/mainview/components/app/library/list-picker";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { PosterWall } from "@/mainview/components/app/shared/poster-wall";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/mainview/components/ui/context-menu";
import { Dialog, DialogContent, DialogTitle } from "@/mainview/components/ui/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/mainview/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/mainview/components/ui/empty";
import { Input } from "@/mainview/components/ui/input";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { SHOW_IN_FOLDER_KEY } from "@/mainview/lib/platform";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const route = getRouteApi("/app/library_/$root");
type StatusTab = "all" | "unmatched" | "matched" | "ignored" | "rules";
type SortKey = "name" | "files";
const STATUS_TABS: StatusTab[] = ["all", "unmatched", "matched", "ignored", "rules"];

/** A series folder, or a video file that sits in the root itself. */
type LibraryRow = RootFolderRow | LibraryFileRow;
const isFile = (row: LibraryRow): row is LibraryFileRow => "byHand" in row;

function tabMatches(tab: StatusTab, row: LibraryRow): boolean {
	if (tab === "rules") {
		return !isFile(row) && row.rules.length > 0;
	}
	return tab === "all" || (tab === "matched" ? row.status === "matched" || row.status === "multiple" : row.status === tab);
}
// minimum tile width; tiles stretch to fill the row like the list and seasons grids
const TILE_WIDTH = 112;
// cover 2:3 + name (2 lines) + status line + row gap
const rowHeight = (tileWidth: number) => Math.round(tileWidth * 1.5) + 6 + 32 + 16 + 14;

function LibraryTile({
	name,
	path,
	subtitle,
	unmatched,
	ignored = false,
	cover,
	badge,
	menu,
	onOpen,
}: {
	name: string;
	path: string;
	subtitle: string;
	unmatched: boolean;
	ignored?: boolean;
	cover: { animeId: number; coverUrl: string } | null;
	badge: ReactNode;
	/** the right-click menu */
	menu: ReactNode;
	onOpen: () => void;
}) {
	return (
		<ContextMenu>
			<ContextMenuTrigger
				render={
					<button
						type='button'
						onClick={onOpen}
						className='group flex w-full flex-col rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
						title={path}
					/>
				}>
				<div
					className={cn(
						"relative aspect-2/3 w-full overflow-hidden rounded-md ring-1 ring-foreground/10 transition-shadow duration-150 group-hover:ring-foreground/25",
						cover ? "bg-muted" : "flex items-center justify-center border border-dashed text-muted-foreground",
						ignored && "opacity-50",
					)}>
					{cover ? <AnimeCover id={cover.animeId} coverUrl={cover.coverUrl} alt='' lazy className='size-full' /> : ignored ? null : <PlusIcon className='size-6' />}
					<span className='absolute right-1.5 bottom-1.5 flex h-4 items-center rounded-full bg-black/60 px-1.5 text-[0.6875rem] text-white tabular-nums'>{badge}</span>
				</div>
				<span className='mt-1.5 line-clamp-2 text-xs leading-snug wrap-anywhere'>{name}</span>
				<span className={cn("w-full truncate text-[0.6875rem]", unmatched ? "text-amber-400" : "text-muted-foreground")}>{subtitle}</span>
			</ContextMenuTrigger>
			<ContextMenuContent className='w-max max-w-72 min-w-48'>{menu}</ContextMenuContent>
		</ContextMenu>
	);
}

/** Series or Movies: decides whether a subfolder is one anime or every file is its own. */
function KindMenu({ root, kind }: { root: string; kind: LibraryKind }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const setKind = trpc.library.setKind.useMutation({ onSuccess: () => Promise.all([utils.library.folders.invalidate(), utils.settings.get.invalidate()]) });
	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button type='button' variant='outline' loading={setKind.isPending} aria-label={t("library.kind.label")} />}>
				{kind === "movies" ? <FilmIcon data-icon='inline-start' /> : <FolderIcon data-icon='inline-start' />}
				{t(`library.kind.${kind}`)}
				<ChevronDownIcon data-icon='inline-end' className='text-muted-foreground' />
			</DropdownMenuTrigger>
			<DropdownMenuContent align='end' className='w-72'>
				<DropdownMenuRadioGroup value={kind} onValueChange={(value) => setKind.mutate({ root, kind: value as LibraryKind })}>
					{LIBRARY_KINDS.map((id) => (
						<DropdownMenuRadioItem key={id} value={id} closeOnClick>
							<span className='flex flex-col'>
								{t(`library.kind.${id}`)}
								<span className='text-xs text-muted-foreground'>{t(`library.kind.${id}Hint`)}</span>
							</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function FolderTile({ row, onOpen }: { row: RootFolderRow; onOpen: () => void }) {
	const { t } = useTranslation();
	const first = row.owners[0];
	const subtitle =
		row.status === "unmatched"
			? t("library.notMatched")
			: row.status === "ignored"
				? t("library.ignored")
				: row.status === "multiple"
					? t("library.multipleAnime", { count: row.owners.length })
					: (first?.title ?? "");
	return (
		<LibraryTile
			name={row.name}
			path={row.path}
			subtitle={subtitle}
			unmatched={row.status === "unmatched"}
			ignored={row.status === "ignored"}
			cover={first ?? null}
			badge={row.files}
			menu={<FolderContextItems row={row} />}
			onOpen={onOpen}
		/>
	);
}

function FileTile({ row, folder, onOpen }: { row: LibraryFileRow; folder: string | null; onOpen: () => void }) {
	const { t } = useTranslation();
	return (
		<LibraryTile
			name={row.name}
			path={row.path}
			subtitle={row.status === "ignored" ? t("library.ignored") : row.owner ? row.owner.title : t("library.notMatched")}
			unmatched={row.status === "unmatched"}
			ignored={row.status === "ignored"}
			cover={row.owner}
			badge={<FilmIcon className='size-3' aria-label={t("library.file.single")} />}
			menu={<FileContextItems file={row} folder={folder} />}
			onOpen={onOpen}
		/>
	);
}

const NO_IDS: ReadonlySet<number> = new Set();
const RULES_DOCS_URL = "https://biyori.moe/docs/library-rules";

function optionalInt(value: string): number | null {
	return value.trim() === "" ? null : Math.trunc(Number(value));
}

function ruleSummary(rule: RootFolderRow["rules"][number], range: string): string {
	const season = rule.season == null ? "" : `S${String(rule.season).padStart(2, "0")} · `;
	const offset = rule.offset === 0 ? "" : ` (${rule.offset > 0 ? "+" : ""}${rule.offset})`;
	return `${season}${range}${offset}`;
}

function RuleChip({
	id,
	label,
	hint,
	value,
	placeholder,
	min,
	onChange,
}: {
	id: string;
	label: string;
	hint: string;
	value: string;
	placeholder: string;
	min?: number;
	onChange: (next: string) => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<label
						htmlFor={id}
						className='flex h-7 items-center gap-1 rounded-md border border-input px-1.5 text-xs text-muted-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/50'
					/>
				}>
				{label}
				<input
					id={id}
					type='number'
					inputMode='numeric'
					min={min}
					value={value}
					placeholder={placeholder}
					onChange={(event) => onChange(event.target.value)}
					className='w-9 bg-transparent text-foreground tabular-nums outline-none placeholder:text-muted-foreground/70 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none'
				/>
			</TooltipTrigger>
			<TooltipContent className='max-w-56'>{hint}</TooltipContent>
		</Tooltip>
	);
}

/** Adds a rule, or with `rule` changes that one in its place. */
function RuleForm({ path, rule, onDone }: { path: string; rule?: RootFolderRow["rules"][number]; onDone?: () => void }) {
	const { t } = useTranslation();
	const id = useId();
	const add = trpc.library.addFolderRule.useMutation();
	const update = trpc.library.updateFolderRule.useMutation();
	const [season, setSeason] = useState(rule?.season?.toString() ?? "");
	const [from, setFrom] = useState(rule?.from.toString() ?? "1");
	const [to, setTo] = useState(rule?.to?.toString() ?? "");
	const [offset, setOffset] = useState(rule?.offset.toString() ?? "0");
	const [picking, setPicking] = useState(false);
	const fromValue = optionalInt(from) ?? 1;
	const toValue = optionalInt(to);
	const invalidRange = toValue != null && toValue < fromValue;
	const pending = add.isPending || update.isPending;
	const error = add.error ?? update.error;
	const save = (animeId: number) => {
		const input = { path, season: optionalInt(season), from: fromValue, to: toValue, offset: optionalInt(offset) ?? 0, animeId };
		if (rule) {
			update.mutate({ ...input, id: rule.id }, { onSuccess: onDone });
			return;
		}
		add.mutate(input, {
			onSuccess: () => {
				setPicking(false);
				setFrom("1");
				setTo("");
				setOffset("0");
				setSeason("");
			},
		});
	};
	return (
		<div className='flex min-h-0 flex-col gap-2'>
			<form
				className='flex flex-wrap items-center gap-1.5'
				onSubmit={(event) => {
					event.preventDefault();
					if (rule && !invalidRange && !pending) {
						save(rule.animeId);
					}
				}}>
				<RuleChip
					id={`${id}-season`}
					label={t("library.rule.seasonShort")}
					hint={t("library.rule.seasonTip")}
					value={season}
					placeholder={t("library.rule.any")}
					min={0}
					onChange={setSeason}
				/>
				<RuleChip id={`${id}-from`} label={t("library.rule.fromShort")} hint={t("library.rule.fromTip")} value={from} placeholder='1' min={0} onChange={setFrom} />
				<RuleChip id={`${id}-to`} label={t("library.rule.toShort")} hint={t("library.rule.toTip")} value={to} placeholder={t("library.rule.last")} min={0} onChange={setTo} />
				<RuleChip id={`${id}-offset`} label={t("library.rule.offsetShort")} hint={t("library.rule.offsetTip")} value={offset} placeholder='0' onChange={setOffset} />
				<div className='ml-auto flex items-center gap-2.5'>
					{rule ? (
						<>
							<Button type='submit' size='xs' loading={update.isPending} disabled={invalidRange}>
								{t("common.save")}
							</Button>
							<Button type='button' variant='link' size='xs' className='px-0' onClick={onDone}>
								{t("library.rule.cancel")}
							</Button>
						</>
					) : (
						<Button type='button' variant='link' size='xs' className='px-0' disabled={invalidRange} onClick={() => setPicking(!picking)}>
							{picking ? t("library.rule.cancel") : t("library.rule.pickAnime")}
						</Button>
					)}
				</div>
			</form>
			{rule && !picking ? (
				<Button type='button' variant='link' size='xs' className='self-start px-0' disabled={invalidRange} onClick={() => setPicking(true)}>
					{t("library.rule.changeAnime")}
				</Button>
			) : null}
			{invalidRange ? <p className='text-xs text-destructive'>{t("library.rule.invalidRange")}</p> : null}
			{error ? <p className='text-xs text-destructive'>{error.message}</p> : null}
			{picking ? <ListPicker path={path} excludeIds={NO_IDS} pending={pending || invalidRange} onPick={save} /> : null}
		</div>
	);
}

function FolderRules({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	const remove = trpc.library.removeFolderRule.useMutation();
	const [open, setOpen] = useState(row.rules.length > 0);
	const [editing, setEditing] = useState<string | null>(null);
	const edited = row.rules.find((rule) => rule.id === editing);
	return (
		<div className='flex min-h-0 flex-col gap-2 border-t pt-2'>
			<button type='button' aria-expanded={open} className='flex items-center gap-1 text-left text-sm font-medium' onClick={() => setOpen(!open)}>
				{t("library.rule.title")}
				<span className='font-normal text-muted-foreground'>· {row.rules.length === 0 ? t("library.rule.none") : row.rules.length}</span>
				<ChevronDownIcon className={cn("ml-auto size-4 text-muted-foreground transition-transform", !open && "-rotate-90")} />
			</button>
			{open ? (
				<>
					{row.rules.length > 0 ? (
						<ul className='flex flex-col gap-1'>
							{row.rules.map((rule) => (
								<li key={rule.id} className={cn("-mx-1 flex items-center gap-1 rounded-md px-1 text-xs", rule.id === editing && "bg-muted")}>
									<span className='shrink-0 text-muted-foreground tabular-nums'>{ruleSummary(rule, t("library.rule.range", { from: rule.from, to: rule.to ?? "…" }))}</span>
									<span className='min-w-0 flex-1 truncate pl-1'>→ {rule.title}</span>
									<Button
										type='button'
										variant='ghost'
										size='icon-xs'
										aria-label={t("library.rule.edit")}
										aria-pressed={rule.id === editing}
										onClick={() => setEditing(rule.id === editing ? null : rule.id)}>
										<PencilIcon />
									</Button>
									<Button type='button' variant='ghost' size='icon-xs' aria-label={t("library.remove")} disabled={remove.isPending} onClick={() => remove.mutate({ id: rule.id })}>
										<XIcon />
									</Button>
								</li>
							))}
						</ul>
					) : null}
					{edited ? <RuleForm key={edited.id} path={row.path} rule={edited} onDone={() => setEditing(null)} /> : <RuleForm key='new' path={row.path} />}
				</>
			) : null}
		</div>
	);
}

const openRulesGuide = () => void desktopRpc.request.openExternal({ url: RULES_DOCS_URL });

/** One list for the sheet's ⋯ button and the tile's right-click menu. */
function useFolderCommands(row: RootFolderRow) {
	const { t } = useTranslation();
	const scan = trpc.library.scanFolder.useMutation();
	const clear = trpc.library.clearFolder.useMutation();
	const unignore = trpc.library.unignoreFolder.useMutation();
	return [
		{ key: "rescan", label: t("library.rescanFolder"), disabled: scan.isPending, run: () => scan.mutate({ path: row.path }) },
		...(row.owners.length > 0 ? [{ key: "rematch", label: t("library.rematchAuto"), disabled: clear.isPending, run: () => clear.mutate({ path: row.path, ignore: false }) }] : []),
		row.status === "ignored"
			? { key: "unignore", label: t("library.unignore"), disabled: unignore.isPending, run: () => unignore.mutate({ path: row.path }) }
			: { key: "ignore", label: t("library.ignoreFolder"), disabled: clear.isPending, run: () => clear.mutate({ path: row.path, ignore: true }) },
	];
}

function FolderContextItems({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	return (
		<>
			<ContextMenuItem onClick={() => void desktopRpc.request.openPath({ path: row.path })}>{t("library.openRoot")}</ContextMenuItem>
			<ContextMenuSeparator />
			{useFolderCommands(row).map((item) => (
				<ContextMenuItem key={item.key} disabled={item.disabled} onClick={item.run}>
					{item.label}
				</ContextMenuItem>
			))}
			<ContextMenuSeparator />
			<ContextMenuItem onClick={openRulesGuide}>{t("library.rule.guide")}</ContextMenuItem>
		</>
	);
}

function FolderMenu({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	const commands = useFolderCommands(row);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button type='button' variant='ghost' size='icon-sm' className='shrink-0' aria-label={t("library.moreActions")} />}>
				<EllipsisIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent align='end' className='min-w-48'>
				{commands.map((item) => (
					<DropdownMenuItem key={item.key} disabled={item.disabled} onClick={item.run}>
						{item.label}
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={openRulesGuide}>{t("library.rule.guide")}</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** One list for the sheet's ⋯ button and the right-click menu. */
function useFileCommands(file: LibraryFileRow, folder: string | null) {
	const { t } = useTranslation();
	const setIgnored = trpc.library.setFileIgnored.useMutation();
	const clearFolder = trpc.library.clearFolder.useMutation();
	const ignored = file.status === "ignored";
	return [
		{
			key: "ignore",
			label: ignored ? t("library.unignore") : t("library.ignoreFile"),
			disabled: setIgnored.isPending,
			run: () => setIgnored.mutate({ path: file.path, ignored: !ignored }),
		},
		...(folder
			? [
					{
						key: "ignoreFolder",
						label: t("library.ignoreNamedFolder", { name: folderDisplayName(folder) }),
						disabled: clearFolder.isPending,
						run: () => clearFolder.mutate({ path: folder, ignore: true }),
					},
				]
			: []),
	];
}

function FileContextItems({ file, folder }: { file: LibraryFileRow; folder: string | null }) {
	const { t } = useTranslation();
	return (
		<>
			<ContextMenuItem onClick={() => void desktopRpc.request.showInFolder({ path: file.path })}>{t(SHOW_IN_FOLDER_KEY)}</ContextMenuItem>
			<ContextMenuSeparator />
			{useFileCommands(file, folder).map((item) => (
				<ContextMenuItem key={item.key} disabled={item.disabled} onClick={item.run}>
					<span className='truncate'>{item.label}</span>
				</ContextMenuItem>
			))}
		</>
	);
}

function FileMenu({ file, folder }: { file: LibraryFileRow; folder: string | null }) {
	const { t } = useTranslation();
	const commands = useFileCommands(file, folder);
	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button type='button' variant='ghost' size='icon-sm' className='shrink-0' aria-label={t("library.moreActions")} />}>
				<EllipsisIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent align='end' className='w-max max-w-72 min-w-48'>
				{commands.map((item) => (
					<DropdownMenuItem key={item.key} disabled={item.disabled} onClick={item.run}>
						<span className='truncate'>{item.label}</span>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** For a part of a show that is a numbered episode on the list service, like "Megazone 23 Part II". Saved on Enter or when the field is left. */
function FileEpisode({ value, max, disabled, onSave }: { value: number; max: number; disabled: boolean; onSave: (episode: number) => void }) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState(String(value));
	const save = () => {
		const next = optionalInt(draft);
		if (next == null || next < 0 || (max > 0 && next > max)) {
			setDraft(String(value));
			return;
		}
		setDraft(String(next));
		if (next !== value) {
			onSave(next);
		}
	};
	return (
		<label className='flex shrink-0 items-center gap-2 text-xs text-muted-foreground'>
			{t("library.file.episodeNumber")}
			<Input
				type='number'
				inputMode='numeric'
				min={0}
				max={max || undefined}
				value={draft}
				disabled={disabled}
				onChange={(event) => setDraft(event.target.value)}
				onBlur={save}
				onKeyDown={(event) => {
					if (event.key === "Enter") {
						event.currentTarget.blur();
					}
				}}
				className='w-14 text-foreground tabular-nums'
			/>
			{max > 0 ? <span className='tabular-nums'>/ {max}</span> : null}
		</label>
	);
}

/** Matches one file to an anime. With `onBack` it was opened from its folder's sheet; `folder` is the subfolder it can be ignored with. */
function FileDrawer({ file, folder = null, onBack }: { file: LibraryFileRow; folder?: string | null; onBack?: () => void }) {
	const { t } = useTranslation();
	const assign = trpc.library.assignFile.useMutation();
	const clear = trpc.library.clearFileMatch.useMutation();
	const unignore = trpc.library.setFileIgnored.useMutation();
	const [changing, setChanging] = useState(false);
	const pending = assign.isPending || clear.isPending;
	const error = assign.error ?? clear.error;
	const owner = file.owner;
	// a file with several episodes ("01-02") keeps the ones from its name
	const [episode, ...others] = file.episodes;
	return (
		<>
			<div className='flex items-start gap-1 pr-8'>
				{onBack ? (
					<Button type='button' variant='ghost' size='icon-xs' aria-label={t("library.file.back")} onClick={onBack}>
						<ChevronLeftIcon />
					</Button>
				) : null}
				<div className='min-w-0 flex-1'>
					<DialogTitle className='wrap-anywhere'>{file.name}</DialogTitle>
					<p className='text-muted-foreground'>
						{owner ? `${t("library.file.episode", { episodes: file.episodes.join(", ") })} · ${file.byHand ? t("library.file.byHand") : t("library.file.auto")} · ` : null}
						<button type='button' className='underline underline-offset-2' onClick={() => void desktopRpc.request.openPath({ path: file.path })}>
							{t("library.file.play")}
						</button>
					</p>
				</div>
				<FileMenu file={file} folder={folder} />
			</div>
			{file.status === "ignored" ? (
				<Empty className='border border-dashed p-4'>
					<EmptyHeader>
						<EmptyTitle>{t("library.ignored")}</EmptyTitle>
						<EmptyDescription>{t("library.ignoredFileHint")}</EmptyDescription>
					</EmptyHeader>
					<Button type='button' variant='outline' size='sm' loading={unignore.isPending} onClick={() => unignore.mutate({ path: file.path, ignored: false })}>
						{t("library.unignore")}
					</Button>
				</Empty>
			) : null}
			{owner ? (
				<>
					<div className='flex items-center gap-3 rounded-lg border bg-card p-2'>
						<AnimeCover id={owner.animeId} coverUrl={owner.coverUrl} alt='' lazy className='h-16 w-11 shrink-0 overflow-hidden rounded-sm' />
						<span className='min-w-0 flex-1'>
							<span className='block truncate font-medium'>{owner.title}</span>
							{owner.onList ? null : <Badge variant='secondary'>{t("library.notOnList")}</Badge>}
						</span>
						{episode != null && others.length === 0 && owner.episodeCount !== 1 ? (
							<FileEpisode
								key={`${owner.animeId}-${episode}`}
								value={episode}
								max={owner.episodeCount}
								disabled={pending}
								onSave={(next) => assign.mutate({ path: file.path, animeId: owner.animeId, episode: next })}
							/>
						) : null}
					</div>
					<div className='flex items-center gap-1'>
						<Button type='button' variant='link' size='xs' className='px-0' onClick={() => setChanging(!changing)}>
							{changing ? t("library.rule.cancel") : t("library.change")}
						</Button>
						{file.byHand ? (
							<>
								<span className='text-muted-foreground'>·</span>
								<Button type='button' variant='link' size='xs' className='px-0' disabled={pending} onClick={() => clear.mutate({ path: file.path })}>
									{t("library.rematchAuto")}
								</Button>
							</>
						) : null}
					</div>
				</>
			) : null}
			{error ? <p className='text-xs text-destructive'>{error.message}</p> : null}
			{file.status !== "ignored" && (owner == null || changing) ? (
				<ListPicker
					path={file.path}
					excludeIds={owner ? new Set([owner.animeId]) : NO_IDS}
					initialQuery={fileSearchText(file.name)}
					pending={pending}
					onPick={(animeId) => assign.mutate({ path: file.path, animeId }, { onSuccess: () => setChanging(false) })}
				/>
			) : null}
		</>
	);
}

/** The folder's files with their matches, for collections where every file is another anime. */
function FolderFiles({
	query,
	open,
	onToggle,
	onOpen,
}: {
	query: { data?: LibraryFileRow[]; isPending: boolean };
	open: boolean;
	onToggle: () => void;
	onOpen: (path: string) => void;
}) {
	const { t } = useTranslation();
	return (
		<div className='flex shrink-0 flex-col gap-2 border-t pt-2'>
			<button type='button' aria-expanded={open} className='flex items-center gap-1 text-left text-sm font-medium' onClick={onToggle}>
				{t("library.files")}
				{query.data ? <span className='font-normal text-muted-foreground'>· {query.data.length}</span> : null}
				<ChevronDownIcon className={cn("ml-auto size-4 text-muted-foreground transition-transform", !open && "-rotate-90")} />
			</button>
			{!open ? null : query.isPending ? (
				<Skeleton className='h-24 w-full' />
			) : (
				<ul className='flex max-h-72 flex-col overflow-y-auto'>
					{(query.data ?? []).map((file) => (
						<li key={file.path}>
							<ContextMenu>
								<ContextMenuTrigger
									render={
										<button
											type='button'
											title={file.path}
											className='flex w-full flex-col rounded-md px-1 py-1 text-left text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 data-popup-open:bg-muted'
											onClick={() => onOpen(file.path)}
										/>
									}>
									<span className='w-full truncate'>{file.name}</span>
									<span className={cn("w-full truncate", file.status === "unmatched" ? "text-amber-400" : "text-muted-foreground")}>
										{file.status === "ignored" ? t("library.ignored") : file.owner ? file.owner.title : t("library.notMatched")}
									</span>
								</ContextMenuTrigger>
								<ContextMenuContent className='min-w-48'>
									<FileContextItems file={file} folder={null} />
								</ContextMenuContent>
							</ContextMenu>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}

/** One sheet, three states: ignored (just the way back), unmatched (the picker is the sheet), matched (the match, rules folded away). */
function FolderDrawer({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	const assign = trpc.library.assignFolder.useMutation();
	const remove = trpc.library.removeFolderOwner.useMutation();
	const unignore = trpc.library.unignoreFolder.useMutation();
	const [mode, setMode] = useState<"change" | "add" | null>(null);
	const [filesOpen, setFilesOpen] = useState(false);
	const [filePath, setFilePath] = useState<string | null>(null);
	const files = trpc.library.folderFiles.useQuery({ path: row.path }, { enabled: filesOpen });
	const file = files.data?.find((entry) => entry.path === filePath);
	const ownerIds = new Set(row.owners.map((owner) => owner.animeId));
	const query = releaseSearchText(row.name);
	const change = async (animeId: number) => {
		await assign.mutateAsync({ path: row.path, animeId });
		for (const owner of row.owners) {
			if (owner.animeId !== animeId) {
				await remove.mutateAsync({ path: row.path, animeId: owner.animeId });
			}
		}
		setMode(null);
	};
	if (file) {
		return <FileDrawer key={file.path} file={file} onBack={() => setFilePath(null)} />;
	}
	return (
		<>
			<div className='flex items-start gap-1 pr-8'>
				<div className='min-w-0 flex-1'>
					<DialogTitle className='truncate'>{row.name}</DialogTitle>
					<p className='text-muted-foreground'>
						{t("library.folderStats", { files: row.files, episodes: row.episodes })}
						{" · "}
						<button type='button' className='underline underline-offset-2' onClick={() => void desktopRpc.request.openPath({ path: row.path })}>
							{t("library.openRoot")}
						</button>
					</p>
				</div>
				<FolderMenu row={row} />
			</div>
			{row.status === "ignored" ? (
				<Empty className='border border-dashed p-4'>
					<EmptyHeader>
						<EmptyTitle>{t("library.ignored")}</EmptyTitle>
						<EmptyDescription>{t("library.ignoredHint")}</EmptyDescription>
					</EmptyHeader>
					<Button type='button' variant='outline' size='sm' loading={unignore.isPending} onClick={() => unignore.mutate({ path: row.path })}>
						{t("library.unignore")}
					</Button>
				</Empty>
			) : row.owners.length === 0 ? (
				<ListPicker path={row.path} excludeIds={NO_IDS} initialQuery={query} />
			) : (
				<>
					{/* scrolls before anything else gets squeezed, so files and rules stay reachable with many titles */}
					<ul className={cn("flex min-h-20 shrink-[999] flex-col gap-2 overflow-y-auto", mode ? "max-h-1/4" : "max-h-1/2")}>
						{row.owners.map((owner) => (
							<li key={owner.animeId} className='flex shrink-0 items-center gap-3 rounded-lg border bg-card p-2'>
								<AnimeCover id={owner.animeId} coverUrl={owner.coverUrl} alt='' lazy className='h-16 w-11 shrink-0 overflow-hidden rounded-sm' />
								<span className='min-w-0 flex-1'>
									<span className='block truncate font-medium'>{owner.title}</span>
									{owner.onList ? null : <Badge variant='secondary'>{t("library.notOnList")}</Badge>}
								</span>
								{row.owners.length > 1 ? (
									<Button
										type='button'
										variant='ghost'
										size='icon-xs'
										aria-label={t("library.remove")}
										disabled={remove.isPending}
										onClick={() => remove.mutate({ path: row.path, animeId: owner.animeId })}>
										<XIcon />
									</Button>
								) : null}
							</li>
						))}
					</ul>
					<div className='flex items-center gap-1'>
						<Button type='button' variant='link' size='xs' className='px-0' onClick={() => setMode(mode === "change" ? null : "change")}>
							{mode === "change" ? t("library.rule.cancel") : t("library.change")}
						</Button>
						<span className='text-muted-foreground'>·</span>
						<Button type='button' variant='link' size='xs' className='px-0' onClick={() => setMode(mode === "add" ? null : "add")}>
							{mode === "add" ? t("library.rule.cancel") : t("library.addAnother")}
						</Button>
					</div>
					{assign.error ? <p className='text-xs text-destructive'>{assign.error.message}</p> : null}
					{mode ? (
						<ListPicker
							key={mode}
							path={row.path}
							excludeIds={ownerIds}
							initialQuery={mode === "change" ? query : ""}
							pending={assign.isPending || remove.isPending}
							onPick={mode === "change" ? (animeId) => void change(animeId) : undefined}
						/>
					) : null}
				</>
			)}
			{row.status === "ignored" ? null : (
				<>
					<FolderFiles query={files} open={filesOpen} onToggle={() => setFilesOpen(!filesOpen)} onOpen={setFilePath} />
					<FolderRules row={row} />
				</>
			)}
		</>
	);
}

export function LibraryRootPage() {
	const { t } = useTranslation();
	const { root } = route.useParams();
	const query = trpc.library.folders.useQuery({ root });
	const scanFolder = trpc.library.scanFolder.useMutation();
	const [filter, setFilter] = useState("");
	const [tab, setTab] = useState<StatusTab>("all");
	const [sort, setSort] = useState<SortKey>("name");
	const [selected, setSelected] = useState<string | null>(null);
	const [open, setOpen] = useState(false);
	const data = query.data;
	const rows: LibraryRow[] = data ? [...data.folders, ...data.files].sort(compareLibraryRows) : [];
	const needle = filter.trim().toLowerCase();
	const visible = rows.filter((row) => tabMatches(tab, row) && (!needle || row.name.toLowerCase().includes(needle)));
	if (sort === "files") {
		const count = (row: LibraryRow) => (isFile(row) ? 1 : row.files);
		visible.sort((a, b) => count(b) - count(a));
	}
	const tabs = STATUS_TABS.map((id) => ({ id, label: `${t(`library.tab.${id}`)} ${rows.filter((row) => tabMatches(id, row)).length}` }));
	const missing = data?.missing ?? false;
	// keep the last row while the drawer animates out
	const selectedRow = rows.find((row) => row.path === selected) ?? null;

	return (
		<div className='flex h-full min-h-0 flex-col gap-3 pt-4'>
			<div className='flex flex-wrap items-start justify-between gap-3 px-4'>
				<div className='flex min-w-0 items-start gap-2'>
					<Button type='button' variant='ghost' size='icon-xs' className='mt-1' aria-label={t("library.back")} render={<Link to='/app/library' />}>
						<ChevronLeftIcon />
					</Button>
					<div className='min-w-0'>
						<h1 className='truncate text-lg font-semibold'>{data?.name ?? root}</h1>
						<p className='truncate text-sm text-muted-foreground'>{root}</p>
					</div>
				</div>
			</div>
			<div className='flex flex-wrap items-center gap-2 border-b px-4 pb-3'>
				<div className='rounded-lg border border-border/60 p-0.5'>
					<CategoryNav
						items={tabs}
						value={tab}
						onValueChange={(id) => setTab(id as StatusTab)}
						aria-label={t("library.status")}
						layoutId='library-folder-tabs'
						arrows={false}
						compact
					/>
				</div>
				<span className='flex-1' />
				<Input className='w-52' value={filter} placeholder={t("library.filterFolders")} onChange={(event) => setFilter(event.target.value)} />
				<DropdownMenu>
					<DropdownMenuTrigger render={<Button type='button' variant='ghost' aria-label={t("library.sortBy")} />}>
						<ArrowUpDownIcon data-icon='inline-start' />
						<span className='max-lg:hidden'>{t(sort === "name" ? "library.name" : "library.files")}</span>
					</DropdownMenuTrigger>
					<DropdownMenuContent align='end'>
						<DropdownMenuRadioGroup value={sort} onValueChange={(value) => setSort(value as SortKey)}>
							<DropdownMenuRadioItem value='name'>{t("library.name")}</DropdownMenuRadioItem>
							<DropdownMenuRadioItem value='files'>{t("library.files")}</DropdownMenuRadioItem>
						</DropdownMenuRadioGroup>
					</DropdownMenuContent>
				</DropdownMenu>
				<div className='flex flex-wrap gap-2'>
					{data ? <KindMenu root={data.root} kind={data.kind} /> : null}
					<Button
						type='button'
						variant='outline'
						loading={scanFolder.isPending}
						disabled={missing}
						onClick={() => {
							scanFolder.mutate({ path: root });
						}}>
						<FolderSearchIcon data-icon='inline-start' />
						{t("library.scanFolders")}
					</Button>
				</div>
			</div>
			{query.isPending ? (
				<Skeleton className='mx-4 h-40 rounded-xl' />
			) : missing || rows.length === 0 ? (
				<Empty className='mx-4 min-h-40 border border-dashed'>
					<EmptyHeader>
						<EmptyMedia variant='icon'>
							<FolderIcon />
						</EmptyMedia>
						<EmptyTitle>{missing ? t("library.folderMissing") : t("library.noSeriesFolders")}</EmptyTitle>
						{missing ? null : <EmptyDescription>{t("library.noSeriesFoldersHint")}</EmptyDescription>}
					</EmptyHeader>
				</Empty>
			) : (
				<ScrollArea gutter={false} className='min-h-0 flex-1' viewportClassName='px-4 pt-1 pb-4'>
					<PosterWall
						items={visible}
						getKey={(row) => row.path}
						tileWidth={TILE_WIDTH}
						stretch
						rowHeight={rowHeight}
						renderTile={(row) => {
							const onOpen = () => {
								setSelected(row.path);
								setOpen(true);
							};
							return isFile(row) ? <FileTile row={row} folder={topSubfolder(root, row.path)} onOpen={onOpen} /> : <FolderTile row={row} onOpen={onOpen} />;
						}}
					/>
				</ScrollArea>
			)}
			<Dialog open={open && selectedRow != null} onOpenChange={setOpen}>
				<DialogContent from='right' className='flex flex-col gap-3 has-data-[slot=folder-peek]:rounded-l-none'>
					{selectedRow == null ? null : isFile(selectedRow) ? (
						<FileDrawer key={selectedRow.path} file={selectedRow} folder={topSubfolder(root, selectedRow.path)} />
					) : (
						<FolderDrawer key={selectedRow.path} row={selectedRow} />
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}

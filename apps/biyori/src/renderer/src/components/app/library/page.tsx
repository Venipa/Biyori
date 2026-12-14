import { useTranslation } from "@biyori/translations/react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { ArrowUpDownIcon, ChevronDownIcon, ChevronLeftIcon, EllipsisIcon, FolderIcon, FolderSearchIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import type { RootFolderRow } from "@/lib/library-summary";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { ListPicker } from "@/mainview/components/app/library/list-picker";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { PosterWall } from "@/mainview/components/app/shared/poster-wall";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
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
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const route = getRouteApi("/app/library_/$root");
type StatusTab = "all" | "unmatched" | "matched" | "ignored" | "rules";
type SortKey = "name" | "files";
const STATUS_TABS: StatusTab[] = ["all", "unmatched", "matched", "ignored", "rules"];

function tabMatches(tab: StatusTab, row: RootFolderRow): boolean {
	if (tab === "rules") {
		return row.rules.length > 0;
	}
	return tab === "all" || (tab === "matched" ? row.status === "matched" || row.status === "multiple" : row.status === tab);
}
const EMPTY_ROWS: RootFolderRow[] = [];
// minimum tile width; tiles stretch to fill the row like the list and seasons grids
const TILE_WIDTH = 112;
// cover 2:3 + name (2 lines) + status line + row gap
const rowHeight = (tileWidth: number) => Math.round(tileWidth * 1.5) + 6 + 32 + 16 + 14;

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
		<button
			type='button'
			onClick={onOpen}
			className='group flex w-full flex-col rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50'
			title={row.path}>
			<div
				className={cn(
					"relative aspect-2/3 w-full overflow-hidden rounded-md ring-1 ring-foreground/10 transition-shadow duration-150 group-hover:ring-foreground/25",
					first ? "bg-muted" : "flex items-center justify-center border border-dashed text-muted-foreground",
					row.status === "ignored" && "opacity-50",
				)}>
				{first ? <AnimeCover id={first.animeId} coverUrl={first.coverUrl} alt='' lazy className='size-full' /> : row.status === "ignored" ? null : <PlusIcon className='size-6' />}
				<span className='absolute right-1.5 bottom-1.5 rounded-full bg-black/60 px-1.5 text-[0.6875rem] text-white tabular-nums'>{row.files}</span>
			</div>
			<span className='mt-1.5 line-clamp-2 text-xs leading-snug'>{row.name}</span>
			<span className={cn("w-full truncate text-[0.6875rem]", row.status === "unmatched" ? "text-amber-400" : "text-muted-foreground")}>{subtitle}</span>
		</button>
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

/** Folder names carry release tags; the matcher does better without them. */
function folderQuery(name: string): string {
	return name
		.replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
		.replace(/[._]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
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

function RuleForm({ path }: { path: string }) {
	const { t } = useTranslation();
	const add = trpc.library.addFolderRule.useMutation();
	const [season, setSeason] = useState("");
	const [from, setFrom] = useState("1");
	const [to, setTo] = useState("");
	const [offset, setOffset] = useState("0");
	const [picking, setPicking] = useState(false);
	const fromValue = optionalInt(from) ?? 1;
	const toValue = optionalInt(to);
	const invalidRange = toValue != null && toValue < fromValue;
	return (
		<div className='flex min-h-0 flex-col gap-2'>
			<div className='flex flex-wrap items-center gap-1.5'>
				<RuleChip
					id='rule-season'
					label={t("library.rule.seasonShort")}
					hint={t("library.rule.seasonTip")}
					value={season}
					placeholder={t("library.rule.any")}
					min={0}
					onChange={setSeason}
				/>
				<RuleChip id='rule-from' label={t("library.rule.fromShort")} hint={t("library.rule.fromTip")} value={from} placeholder='1' min={0} onChange={setFrom} />
				<RuleChip id='rule-to' label={t("library.rule.toShort")} hint={t("library.rule.toTip")} value={to} placeholder={t("library.rule.last")} min={0} onChange={setTo} />
				<RuleChip id='rule-offset' label={t("library.rule.offsetShort")} hint={t("library.rule.offsetTip")} value={offset} placeholder='0' onChange={setOffset} />
				<Button type='button' variant='link' size='xs' disabled={invalidRange} onClick={() => setPicking(!picking)}>
					{picking ? t("library.rule.cancel") : t("library.rule.pickAnime")}
				</Button>
			</div>
			{invalidRange ? <p className='text-xs text-destructive'>{t("library.rule.invalidRange")}</p> : null}
			{add.error ? <p className='text-xs text-destructive'>{add.error.message}</p> : null}
			{picking ? (
				<ListPicker
					path={path}
					excludeIds={NO_IDS}
					pending={add.isPending || invalidRange}
					onPick={(animeId) => {
						add.mutate(
							{ path, season: optionalInt(season), from: fromValue, to: toValue, offset: optionalInt(offset) ?? 0, animeId },
							{
								onSuccess: () => {
									setPicking(false);
									setFrom("1");
									setTo("");
									setOffset("0");
									setSeason("");
								},
							},
						);
					}}
				/>
			) : null}
		</div>
	);
}

function FolderRules({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	const remove = trpc.library.removeFolderRule.useMutation();
	const [open, setOpen] = useState(row.rules.length > 0);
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
								<li key={rule.id} className='flex items-center gap-2 text-xs'>
									<span className='shrink-0 text-muted-foreground tabular-nums'>{ruleSummary(rule, t("library.rule.range", { from: rule.from, to: rule.to ?? "…" }))}</span>
									<span className='min-w-0 flex-1 truncate'>→ {rule.title}</span>
									<Button type='button' variant='ghost' size='icon-xs' aria-label={t("library.remove")} disabled={remove.isPending} onClick={() => remove.mutate({ id: rule.id })}>
										<XIcon />
									</Button>
								</li>
							))}
						</ul>
					) : null}
					<RuleForm path={row.path} />
				</>
			) : null}
		</div>
	);
}

function FolderMenu({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	const scan = trpc.library.scanFolder.useMutation();
	const clear = trpc.library.clearFolder.useMutation();
	const unignore = trpc.library.unignoreFolder.useMutation();
	return (
		<DropdownMenu>
			<DropdownMenuTrigger render={<Button type='button' variant='ghost' size='icon-sm' className='shrink-0' aria-label={t("library.moreActions")} />}>
				<EllipsisIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent align='end' className='min-w-48'>
				<DropdownMenuItem disabled={scan.isPending} onClick={() => scan.mutate({ path: row.path })}>
					{t("library.rescanFolder")}
				</DropdownMenuItem>
				{row.owners.length > 0 ? (
					<DropdownMenuItem disabled={clear.isPending} onClick={() => clear.mutate({ path: row.path, ignore: false })}>
						{t("library.rematchAuto")}
					</DropdownMenuItem>
				) : null}
				{row.status === "ignored" ? (
					<DropdownMenuItem disabled={unignore.isPending} onClick={() => unignore.mutate({ path: row.path })}>
						{t("library.unignore")}
					</DropdownMenuItem>
				) : (
					<DropdownMenuItem disabled={clear.isPending} onClick={() => clear.mutate({ path: row.path, ignore: true })}>
						{t("library.ignoreFolder")}
					</DropdownMenuItem>
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={() => void desktopRpc.request.openExternal({ url: RULES_DOCS_URL })}>{t("library.rule.guide")}</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

/** One sheet, three states: ignored (just the way back), unmatched (the picker is the sheet), matched (the match, rules folded away). */
function FolderDrawer({ row }: { row: RootFolderRow }) {
	const { t } = useTranslation();
	const assign = trpc.library.assignFolder.useMutation();
	const remove = trpc.library.removeFolderOwner.useMutation();
	const unignore = trpc.library.unignoreFolder.useMutation();
	const [mode, setMode] = useState<"change" | "add" | null>(null);
	const ownerIds = new Set(row.owners.map((owner) => owner.animeId));
	const query = folderQuery(row.name);
	const change = async (animeId: number) => {
		await assign.mutateAsync({ path: row.path, animeId });
		for (const owner of row.owners) {
			if (owner.animeId !== animeId) {
				await remove.mutateAsync({ path: row.path, animeId: owner.animeId });
			}
		}
		setMode(null);
	};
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
					<ul className='flex flex-col gap-2'>
						{row.owners.map((owner) => (
							<li key={owner.animeId} className='flex items-center gap-3 rounded-lg border bg-card p-2'>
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
			{row.status === "ignored" ? null : <FolderRules row={row} />}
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
	const rows = data?.folders ?? EMPTY_ROWS;
	const needle = filter.trim().toLowerCase();
	const visible = rows.filter((row) => tabMatches(tab, row) && (!needle || row.name.toLowerCase().includes(needle)));
	if (sort === "files") {
		visible.sort((a, b) => b.files - a.files);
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
						renderTile={(row) => (
							<FolderTile
								row={row}
								onOpen={() => {
									setSelected(row.path);
									setOpen(true);
								}}
							/>
						)}
					/>
				</ScrollArea>
			)}
			<Dialog open={open && selectedRow != null} onOpenChange={setOpen}>
				<DialogContent from='right' className='flex flex-col gap-3 has-data-[slot=folder-peek]:rounded-l-none'>
					{selectedRow ? <FolderDrawer key={selectedRow.path} row={selectedRow} /> : null}
				</DialogContent>
			</Dialog>
		</div>
	);
}

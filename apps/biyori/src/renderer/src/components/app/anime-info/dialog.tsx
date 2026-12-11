import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import type { inferRouterOutputs } from "@trpc/server";
import { CheckIcon, CircleAlertIcon, EllipsisIcon, FolderOpen, PencilIcon, PlayIcon, PlusIcon, RefreshCwIcon, XIcon } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import AnilistIcon from "@/assets/anilist.svg?react";
import KitsuIcon from "@/assets/kitsu.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { desktopRpc } from "@/desktop-rpc";
import { formatScore } from "@/lib/anilist-score";
import { titleStrings } from "@/lib/anime-titles";
import type { AnimeInfoFormInput } from "@/lib/schemas/anime-list-entry";
import { joinTitleList, splitTitleList } from "@/lib/split-title-list";
import type { AnimeInfoTab } from "@/mainview/components/anime-list-view";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { EpisodeCountInput } from "@/mainview/components/app/anime/episode-count-input";
import { AnimeListAction, AnimeListStatusSelect, listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { AnimeInfoBackHistory } from "@/mainview/components/app/anime-info/back-history";
import { AnimeEpisodesTab } from "@/mainview/components/app/anime-info/episodes-tab";
import { AnimeInfoFormContext, dirtyFields, useAnimeInfoForm, useAnimeInfoFormApi } from "@/mainview/components/app/anime-info/info-form";
import { externalItems, externalLabel, externalUrl } from "@/mainview/components/app/anime-info/item-commands";
import { AnimeOverview } from "@/mainview/components/app/anime-info/overview";
import { AnimeInfoPoster } from "@/mainview/components/app/anime-info/poster";
import { RelatedMediaSection } from "@/mainview/components/app/anime-info/related-media";
import { AnimeScoreFields } from "@/mainview/components/app/anime-info/score-control";
import { AnimeInfoSheetPeek } from "@/mainview/components/app/anime-info/sheet-peek";
import { AnimeStatusNotice } from "@/mainview/components/app/anime-info/status-notice";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { SaveBar } from "@/mainview/components/app/shared/save-bar";
import { useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { DateField } from "@/mainview/components/ui/date-field";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from "@/mainview/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { Hint } from "@/mainview/components/ui/hint";
import { Input } from "@/mainview/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/mainview/components/ui/input-group";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Textarea } from "@/mainview/components/ui/textarea";
import { useAnilistScoreFormat } from "@/mainview/lib/anilist-score-format";
import { type AnimeInfoFrame, visibleAnimeInfoSheets } from "@/mainview/lib/anime-info-stack";
import { type InputField, numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { pickLibraryFolderPath } from "@/mainview/lib/library-folder";
import { getNeighborAnimeId } from "@/mainview/lib/selected-anime";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";
import { type ListStatus, listStatusSchema } from "@/shared/list";

/** ids belong to the active service; the other list sites get a title search */
const POSTER_LINK_KINDS = ["anilist", "mal", "kitsu"] as const;
function posterLinkIcon(kind: (typeof POSTER_LINK_KINDS)[number]): React.ReactNode {
	switch (kind) {
		case "anilist":
			return <AnilistIcon className='size-4' />;
		case "mal":
			return <MyAnimeListIcon className='size-4' />;
		default:
			return <KitsuIcon className='size-4' />;
	}
}
const MORE_LINK_KINDS = externalItems.map((item) => item.kind).filter((kind) => !(POSTER_LINK_KINDS as readonly string[]).includes(kind));

type AnimeDetail = NonNullable<inferRouterOutputs<AppRouter>["anime"]["byId"]>;
const EMPTY_HISTORY: AnimeInfoFrame[] = [];

function toDateInput(value: string | null | undefined): string {
	if (!value) {
		return "";
	}
	return value.slice(0, 10);
}

export function AnimeInfoDialog({
	open,
	anime,
	ensureError,
	infoTab,
	onOpenChange,
	onOpenChangeComplete,
	onNavigate,
	onInfoTabChange,
	onBackTo,
	history = EMPTY_HISTORY,
}: {
	open: boolean;
	anime: AnimeDetail | null;
	ensureError?: string;
	infoTab?: AnimeInfoTab;
	onOpenChange: (open: boolean) => void;
	onOpenChangeComplete?: (open: boolean) => void;
	onNavigate?: (id: number) => void;
	onInfoTabChange?: (tab: AnimeInfoTab) => void;
	onBackTo?: (index: number) => void;
	history?: AnimeInfoFrame[];
}) {
	const { t } = useTranslation();
	const currentFrame: AnimeInfoFrame | undefined = anime
		? {
				id: anime.id,
				infoTab: infoTab ?? "main",
				title: anime.title,
				coverUrl: anime.coverUrl,
				season: anime.season,
			}
		: undefined;
	const peeks = visibleAnimeInfoSheets(history, currentFrame).slice(0, -1);
	return (
		<Dialog open={open} onOpenChange={onOpenChange} onOpenChangeComplete={onOpenChangeComplete} modal>
			<DialogContent
				from='bottom'
				showCloseButton={false}
				className='flex max-w-[960px] flex-col items-stretch justify-start gap-0 overflow-hidden rounded-none p-0 sm:max-w-[960px]'
				underlay={
					<div className='pointer-events-none fixed top-8 right-0 bottom-0 left-0 z-50 mx-auto w-full max-w-[960px] sm:max-w-[960px]'>
						<AnimatePresence>
							{peeks.map((frame, index) => (
								<AnimeInfoSheetPeek key={frame.id} frame={frame} depth={(2 - peeks.length + index) as 0 | 1} />
							))}
						</AnimatePresence>
					</div>
				}
				onKeyDownCapture={(event) => {
					if (event.key === "Escape" && history.length > 0 && onBackTo) {
						event.preventDefault();
						event.stopPropagation();
						onBackTo(history.length - 1);
						return;
					}
					if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
						return;
					}
					const target = event.target;
					if (target instanceof HTMLElement && target.closest("input, textarea, select, [data-slot=select-content], [contenteditable=true]")) {
						return;
					}
					if (!anime || !onNavigate) {
						return;
					}
					const nextId = getNeighborAnimeId(anime.id, event.key === "ArrowRight" ? 1 : -1);
					if (!nextId) {
						return;
					}
					event.preventDefault();
					event.stopPropagation();
					onNavigate(nextId);
				}}>
				<DialogTitle className='sr-only'>{anime?.title ?? t("anime.animeInformation")}</DialogTitle>
				{anime ? (
					<PanelBoundary>
						<AnimeInfoBody
							key={anime.id}
							anime={anime}
							infoTab={infoTab ?? "main"}
							readOnly={!anime.onList}
							history={history}
							onBackTo={onBackTo}
							onInfoTabChange={onInfoTabChange}
							onAdded={(id) => {
								onNavigate?.(id);
							}}
						/>
					</PanelBoundary>
				) : null}

				{!anime ? (
					<DialogFooter className='mt-0 rounded-b-none p-0!'>
						{ensureError ? <p className='mr-auto text-sm text-destructive'>{ensureError}</p> : null}
						<DialogClose render={<Button variant='outline' />}>{t("common.cancel")}</DialogClose>
						<Button type='button' onClick={() => onOpenChange(false)}>
							{t("common.ok")}
						</Button>
					</DialogFooter>
				) : null}
			</DialogContent>
		</Dialog>
	);
}

/** Plays the episode after the saved progress; hidden until that file is in the library. */
function PlayNextEpisodeButton({ animeId, episodesWatched, episodes }: { animeId: number; episodesWatched: number; episodes: number }) {
	const { t } = useTranslation();
	const next = episodesWatched + 1;
	const local = trpc.library.episodes.useQuery({ animeId }, { enabled: episodes <= 0 || next <= episodes });
	const playEpisode = trpc.library.playEpisode.useMutation();
	if (!local.data?.some((file) => file.episode === next)) {
		return null;
	}
	return (
		<Button
			type='button'
			disabled={playEpisode.isPending}
			onClick={() => {
				void playEpisode.mutateAsync({ animeId, episode: next });
			}}>
			<PlayIcon className='fill-current' />
			{t("anime.playEpisodeNumber", { episode: next })}
		</Button>
	);
}

type EditField = "progress" | "score" | "rewatching" | "timesRewatched" | "dateStarted" | "dateCompleted" | "notes" | "userSynonyms" | "folder" | "fansub";

/** Progress, score and list status of the form, beside the title on every tab. */
function EntrySummary({ episodes }: { episodes: number }) {
	const { t } = useTranslation();
	const scoreFormat = useAnilistScoreFormat();
	const { form } = useAnimeInfoForm();
	const { progress, score, status } = useStore(form.store, (state) => state.values);
	const scored = typeof score === "number" && score > 0;
	return (
		<Badge variant='secondary' className='mb-1 tabular-nums'>
			{t("anime.progressOf", { progress: typeof progress === "number" ? progress : 0, total: episodes > 0 ? episodes : t("seasons.unknownMark") })}
			{scored ? <span>· ★ {formatScore(score, scoreFormat)}</span> : null}
			<span>· {listStatusLabel(status)}</span>
		</Badge>
	);
}

/** Read-then-edit: shows the value; a click swaps in that field's editor. */
function EditRow({
	label,
	htmlFor,
	editing,
	dirty,
	display,
	displayClassName,
	align = "center",
	invalid,
	errors,
	onEdit,
	onDone,
	children,
}: {
	label: string;
	htmlFor?: string;
	editing: boolean;
	dirty?: boolean;
	display: React.ReactNode;
	displayClassName?: string;
	align?: "center" | "start";
	invalid?: boolean;
	errors?: Array<{ message?: string } | undefined>;
	onEdit: () => void;
	onDone: () => void;
	children: React.ReactNode;
}) {
	const { t } = useTranslation();
	const editorRef = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (!editing) {
			return;
		}
		// next frame: the read button that had focus unmounts in this commit
		const frame = requestAnimationFrame(() => editorRef.current?.querySelector<HTMLElement>("input:not(:disabled), textarea, button:not(:disabled)")?.focus());
		return () => cancelAnimationFrame(frame);
	}, [editing]);
	if (!editing) {
		return (
			<button
				type='button'
				onClick={onEdit}
				className='group -mx-2 grid min-h-11 grid-cols-[8.25rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none'>
				<span className='flex items-center gap-1.5 text-muted-foreground'>
					{label}
					{dirty ? <span className='size-1.5 rounded-full bg-primary' aria-hidden /> : null}
				</span>
				<span className={cn("min-w-0 truncate", displayClassName)}>{display}</span>
				<PencilIcon className='size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100' />
			</button>
		);
	}
	return (
		<div
			ref={editorRef}
			className='-mx-2 flex min-h-11 flex-col justify-center rounded-md bg-muted/40 px-2 py-1'
			onKeyDown={(event) => {
				if (event.key === "Escape") {
					event.stopPropagation();
					onDone();
				}
			}}>
			<ListEditRow label={label} htmlFor={htmlFor} align={align} invalid={invalid} errors={errors}>
				<div className='flex items-start gap-2'>
					<div className='min-w-0 flex-1'>{children}</div>
					<Button type='button' variant='ghost' size='icon-sm' aria-label={t("anime.doneEditing")} onClick={onDone}>
						<CheckIcon />
					</Button>
				</div>
			</ListEditRow>
		</div>
	);
}

function formatDay(value: string | null | undefined): string | null {
	if (!value) {
		return null;
	}
	const date = new Date(`${value.slice(0, 10)}T00:00:00`);
	return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function MyListRows({ anime }: { anime: AnimeDetail }) {
	const { t } = useTranslation();
	const scoreFormat = useAnilistScoreFormat();
	const { form, defaultValues } = useAnimeInfoForm();
	const values = useStore(form.store, (state) => state.values);
	const dirty = dirtyFields(values, defaultValues);
	const notes = String(values.notes ?? "");
	const folder = String(values.folder ?? "");
	const fansub = String(values.fansub ?? "");
	const timesRewatched = Number(values.timesRewatched);
	const [editing, setEditing] = useState<EditField | null>(null);
	const baseId = useId();
	const parsedStatus = listStatusSchema.safeParse(anime.status);
	const episodeMax = anime.episodes > 0 ? anime.episodes : 9999;
	const none = <span className='text-muted-foreground'>-</span>;
	const row = (field: EditField) => ({
		htmlFor: `${baseId}-${field}`,
		editing: editing === field,
		dirty: dirty.includes(field),
		onEdit: () => setEditing(field),
		onDone: () => setEditing(null),
	});
	const userTitles = splitTitleList(String(values.userSynonyms ?? ""));

	return (
		<div className='flex flex-col gap-0.5 pr-3 pb-3'>
			<form.Field name='progress'>
				{(field) => (
					<EditRow
						{...row("progress")}
						label={t("anime.episodesWatched")}
						align='start'
						invalid={!field.state.meta.isValid}
						errors={field.state.meta.errors}
						display={
							<span className='tabular-nums'>
								{t("anime.progressOf", {
									progress: typeof field.state.value === "number" ? field.state.value : 0,
									total: anime.episodes > 0 ? anime.episodes : t("seasons.unknownMark"),
								})}
							</span>
						}>
						<EpisodeCountInput
							id={`${baseId}-progress`}
							value={typeof field.state.value === "number" ? field.state.value : 0}
							max={episodeMax}
							total={anime.episodes}
							invalid={!field.state.meta.isValid}
							onBlur={field.handleBlur}
							onChange={field.handleChange}
						/>
					</EditRow>
				)}
			</form.Field>
			<form.Field name='score'>
				{(field) => (
					<EditRow
						{...row("score")}
						label={t("anime.score")}
						invalid={!field.state.meta.isValid}
						errors={field.state.meta.errors}
						display={typeof field.state.value === "number" && field.state.value > 0 ? formatScore(field.state.value, scoreFormat) : none}>
						<div className='flex items-center gap-2'>
							<div className='min-w-0 flex-1'>
								<AnimeScoreFields
									id={`${baseId}-score`}
									raw={typeof field.state.value === "number" && field.state.value > 0 ? field.state.value : null}
									format={scoreFormat}
									onChange={field.handleChange}
								/>
							</div>
							<Button
								type='button'
								variant='ghost'
								size='icon'
								aria-label={t("anime.clearScore")}
								disabled={!(typeof field.state.value === "number" && field.state.value > 0)}
								onClick={() => {
									field.handleChange(null);
								}}>
								<XIcon />
							</Button>
						</div>
					</EditRow>
				)}
			</form.Field>
			<form.Field name='rewatching'>
				{(field) => (
					<EditRow {...row("rewatching")} label={t("anime.rewatching")} display={field.state.value ? t("anime.yes") : t("anime.no")}>
						<Checkbox
							id={`${baseId}-rewatching`}
							checked={Boolean(field.state.value)}
							onCheckedChange={(checked) => {
								const on = checked === true;
								field.handleChange(on);
								if (on) {
									form.setFieldValue("status", "Currently watching");
									if (parsedStatus.success && parsedStatus.data === "Completed" && anime.episodes > 0 && form.getFieldValue("progress") === anime.episodes) {
										form.setFieldValue("progress", 0);
									}
									return;
								}
								if (parsedStatus.success) {
									form.setFieldValue("status", parsedStatus.data);
								}
								if (form.getFieldValue("progress") === 0) {
									form.setFieldValue("progress", anime.episodesWatched ?? 0);
								}
							}}
						/>
					</EditRow>
				)}
			</form.Field>
			<form.Field name='timesRewatched'>
				{(field) => (
					<EditRow
						{...row("timesRewatched")}
						label={t("anime.timesRewatched")}
						errors={field.state.meta.errors}
						display={<span className='tabular-nums'>{Number.isFinite(timesRewatched) ? timesRewatched : 0}</span>}>
						<Input id={`${baseId}-timesRewatched`} className='w-20' type='number' min={0} {...numberInputProps(field)} />
					</EditRow>
				)}
			</form.Field>
			<form.Field name='dateStarted'>
				{(field) => (
					<EditRow
						{...row("dateStarted")}
						label={t("anime.started")}
						invalid={!field.state.meta.isValid}
						errors={field.state.meta.errors}
						display={formatDay(field.state.value) ?? none}>
						<DateField id={`${baseId}-dateStarted`} value={field.state.value ?? ""} invalid={!field.state.meta.isValid} onBlur={field.handleBlur} onChange={field.handleChange} />
					</EditRow>
				)}
			</form.Field>
			<form.Field name='dateCompleted'>
				{(field) => (
					<EditRow
						{...row("dateCompleted")}
						label={t("anime.finished")}
						invalid={!field.state.meta.isValid}
						errors={field.state.meta.errors}
						display={formatDay(field.state.value) ?? none}>
						<DateField id={`${baseId}-dateCompleted`} value={field.state.value ?? ""} invalid={!field.state.meta.isValid} onBlur={field.handleBlur} onChange={field.handleChange} />
					</EditRow>
				)}
			</form.Field>
			<form.Field name='notes'>
				{(field) => (
					<EditRow
						{...row("notes")}
						label={t("anime.notes")}
						align='start'
						errors={field.state.meta.errors}
						displayClassName='line-clamp-3 whitespace-pre-line'
						display={notes.trim() ? notes : <span className='text-muted-foreground'>{t("anime.addNote")}</span>}>
						<Textarea id={`${baseId}-notes`} {...textInputProps(field)} />
					</EditRow>
				)}
			</form.Field>
			<h3 className='mt-3 mb-1 text-sm font-semibold'>{t("anime.matching")}</h3>
			<form.Field name='userSynonyms'>
				{(field) => (
					<EditRow
						{...row("userSynonyms")}
						label={t("anime.alternativeTitles")}
						align='start'
						invalid={!field.state.meta.isValid}
						displayClassName='whitespace-normal'
						display={
							userTitles.length > 0 ? (
								<span className='flex flex-wrap gap-1'>
									{userTitles.map((title) => (
										<Badge key={title} variant='outline'>
											{title}
										</Badge>
									))}
								</span>
							) : (
								<span className='text-muted-foreground'>{t("anime.noMatchingTitles")}</span>
							)
						}>
						<UserSynonymsField
							id={`${baseId}-userSynonyms`}
							defaultTitles={titleStrings(anime.titles).filter((title) => title.toLowerCase() !== anime.title.toLowerCase())}
							value={field.state.value}
							onChange={field.handleChange}
							errors={field.state.meta.errors}
						/>
					</EditRow>
				)}
			</form.Field>
			<form.Field name='folder'>
				{(field) => (
					<EditRow {...row("folder")} label={t("anime.folder")} errors={field.state.meta.errors} display={folder.trim() ? <span title={folder}>{folder}</span> : none}>
						<AnimeFolderInput id={`${baseId}-folder`} field={field} />
					</EditRow>
				)}
			</form.Field>
			<form.Field name='fansub'>
				{(field) => (
					<EditRow {...row("fansub")} label={t("anime.fansubGroup")} errors={field.state.meta.errors} display={fansub.trim() ? fansub : none}>
						<Input id={`${baseId}-fansub`} {...textInputProps(field)} />
					</EditRow>
				)}
			</form.Field>
		</div>
	);
}

function ListEditRow({
	label,
	htmlFor,
	align = "center",
	invalid,
	errors,
	children,
}: {
	label: string;
	htmlFor?: string;
	align?: "center" | "start";
	invalid?: boolean;
	errors?: Array<{ message?: string } | undefined>;
	children: React.ReactNode;
}) {
	return (
		<Field
			orientation='horizontal'
			data-invalid={invalid || undefined}
			className={cn("grid grid-cols-[8.25rem_minmax(0,1fr)] gap-x-3 gap-y-1", align === "start" ? "items-start" : "items-center")}>
			<FieldLabel htmlFor={htmlFor} className={cn("font-normal text-muted-foreground", align === "start" && "pt-2")}>
				{label}
			</FieldLabel>
			<div className='min-w-0'>{children}</div>
			<FieldError className='col-start-2' errors={errors} />
		</Field>
	);
}

function AnimeFolderInput({ id, field }: { id: string; field: InputField<string> }) {
	const { t } = useTranslation();
	const scanFolder = trpc.library.scanFolder.useMutation();
	const path = String(field.state.value).trim();

	const scanIfPresent = (next: string) => {
		const normalized = next.trim();
		if (normalized.length === 0) {
			return;
		}
		void scanFolder.mutateAsync({ path: normalized });
	};

	return (
		<InputGroup>
			<InputGroupInput id={id} {...textInputProps(field)} />
			<InputGroupAddon align='inline-end' className='gap-1'>
				<Hint content={t("anime.scanFolderHint")}>
					<InputGroupButton
						size='icon-xs'
						aria-label={t("anime.scanFolder")}
						loading={scanFolder.isPending}
						disabled={path.length === 0}
						onClick={() => {
							scanIfPresent(path);
						}}>
						<RefreshCwIcon />
					</InputGroupButton>
				</Hint>
				<InputGroupButton
					size='icon-xs'
					aria-label={t("anime.browseFolder")}
					onClick={() => {
						void pickLibraryFolderPath().then((picked) => {
							if (!picked) {
								return;
							}
							field.handleChange(picked);
							scanIfPresent(picked);
						});
					}}>
					<FolderOpen />
				</InputGroupButton>
			</InputGroupAddon>
		</InputGroup>
	);
}

function AnimeInfoBody({
	anime,
	infoTab,
	readOnly = false,
	onAdded,
	onBackTo,
	onInfoTabChange,
	history,
}: {
	anime: AnimeDetail;
	infoTab: AnimeInfoTab;
	readOnly?: boolean;
	onAdded?: (id: number) => void;
	onBackTo?: (index: number) => void;
	onInfoTabChange?: (tab: AnimeInfoTab) => void;
	history: AnimeInfoFrame[];
}) {
	const service = useActiveService();
	const { t } = useTranslation();
	const parsedStatus = listStatusSchema.safeParse(anime.status);
	// held in state: useForm re-applies its options every render, so a literal would undo reset(saved)
	const [defaultValues, setDefaultValues] = useState<AnimeInfoFormInput>(() => ({
		status: parsedStatus.success ? parsedStatus.data : "Plan to watch",
		progress: anime.episodesWatched ?? 0,
		notes: anime.notes ?? "",
		rewatching: Boolean(anime.rewatching),
		score: anime.score && anime.score > 0 ? anime.score : null,
		timesRewatched: anime.timesRewatched ?? 0,
		dateStarted: toDateInput(anime.dateStarted),
		dateCompleted: toDateInput(anime.dateCompleted),
		folder: anime.folder ?? "",
		fansub: anime.fansub ?? "",
		userSynonyms: anime.userSynonyms ?? "",
	}));
	const [serverError, setServerError] = useState<string | null>(null);
	const form = useAnimeInfoFormApi(defaultValues);
	const setListStatus = (onChange: (value: ListStatus) => void, value: ListStatus) => {
		onChange(value);
		if (value === "Completed" && anime.episodes > 0) {
			form.setFieldValue("progress", anime.episodes);
		}
	};

	return (
		<AnimeInfoFormContext
			value={{
				form,
				defaultValues,
				resetTo: (values) => {
					setDefaultValues(values);
					form.reset(values);
				},
				serverError,
				setServerError,
			}}>
			<div className='flex min-h-0 flex-1 flex-col'>
				<div className='relative h-40 w-full shrink-0 bg-muted'>
					<div className='absolute inset-0 overflow-hidden'>
						{anime.bannerUrl ? <AnimeCover id={anime.id} kind='banner' sourceUrl={anime.bannerUrl} alt='' className='size-full' /> : null}
						<div className='pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-linear-to-t from-popover to-transparent' />
					</div>
					{history.length > 0 && onBackTo ? <AnimeInfoBackHistory history={history} onBackTo={onBackTo} /> : null}
				</div>

				<div className='relative z-10 -mt-14 flex min-h-0 flex-1 gap-4 px-4'>
					<div className='flex w-56 shrink-0 flex-col gap-2 self-start'>
						<AnimeInfoPoster id={anime.id} title={anime.title} coverUrl={anime.coverUrl} />
						<div className='grid grid-cols-4 gap-1'>
							{POSTER_LINK_KINDS.map((kind) => (
								<Button
									key={kind}
									type='button'
									variant='outline'
									title={externalLabel(kind)}
									aria-label={externalLabel(kind)}
									onClick={() => {
										const url = externalUrl(kind, anime.title, anime.id, service);
										if (url) {
											void desktopRpc.request.openExternal({ url });
										}
									}}>
									{posterLinkIcon(kind)}
								</Button>
							))}
							<DropdownMenu>
								<DropdownMenuTrigger render={<Button type='button' variant='outline' title={t("anime.moreLinks")} aria-label={t("anime.moreLinks")} />}>
									<EllipsisIcon />
								</DropdownMenuTrigger>
								<DropdownMenuContent align='end'>
									{MORE_LINK_KINDS.map((kind) => (
										<DropdownMenuItem
											key={kind}
											onClick={() => {
												const url = externalUrl(kind, anime.title, anime.id, service);
												if (url) {
													void desktopRpc.request.openExternal({ url });
												}
											}}>
											{externalLabel(kind)}
										</DropdownMenuItem>
									))}
								</DropdownMenuContent>
							</DropdownMenu>
						</div>
						{readOnly ? (
							<AnimeListAction mediaId={anime.id} onAdded={onAdded} />
						) : (
							<form.Field name='status'>
								{(field) => (
									<AnimeListStatusSelect
										value={field.state.value}
										aria-label={t("anime.listStatus")}
										onValueChange={(value) => {
											setListStatus(field.handleChange, value);
										}}
									/>
								)}
							</form.Field>
						)}
						{readOnly ? null : <PlayNextEpisodeButton animeId={anime.id} episodesWatched={anime.episodesWatched ?? 0} episodes={anime.episodes} />}
						<AnimeStatusNotice
							anime={{
								airingStatus: anime.airingStatus,
								lastAiredEpisode: anime.lastAiredEpisode,
								nextAiringAt: anime.nextAiringAt,
								endDate: anime.endDate,
								ratedRank: anime.ratedRank,
								popularRank: anime.popularRank,
							}}
						/>
					</div>
					<div className='flex min-h-0 min-w-0 flex-1 flex-col gap-2'>
						<div className='flex min-h-14 shrink-0 flex-wrap items-end gap-x-3 gap-y-1'>
							<h2 className='cursor-text text-balance text-lg font-semibold text-foreground select-text drop-shadow-sm'>{anime.title}</h2>
							{readOnly ? null : <EntrySummary episodes={anime.episodes} />}
						</div>
						<CategoryNav
							layoutId='anime-info-tabs'
							aria-label={t("anime.animeInformation")}
							value={infoTab}
							onValueChange={(id) => {
								if (id === "main" || id === "episodes" || id === "list") {
									onInfoTabChange?.(id);
								}
							}}
							items={[
								{ id: "main", label: t("anime.overview") },
								{ id: "episodes", label: t("anime.episodes") },
								{ id: "list", label: t("anime.myList") },
							]}
						/>
						{infoTab === "main" ? (
							<ScrollArea className='h-full min-h-0 flex-1' viewportClassName=' px-2 pt-2'>
								<div className='flex flex-col gap-4 pr-3 pb-3'>
									<AnimeOverview anime={anime} />
									<RelatedMediaSection items={anime.related} from={{ title: anime.title, coverUrl: anime.coverUrl, season: anime.season }} />
								</div>
							</ScrollArea>
						) : infoTab === "episodes" ? (
							<ScrollArea className='h-full min-h-0 flex-1' viewportClassName='px-2 pt-2 pb-16'>
								<AnimeEpisodesTab anime={anime} readOnly={readOnly} />
							</ScrollArea>
						) : (
							<ScrollArea className='h-full min-h-0 flex-1' viewportClassName='px-2 pt-2 pb-16'>
								{readOnly ? (
									<div className='flex flex-col gap-3 pb-3'>
										<p className='text-sm text-muted-foreground'>{t("anime.notInList")}</p>
									</div>
								) : (
									<MyListRows anime={anime} />
								)}
							</ScrollArea>
						)}
					</div>
				</div>
			</div>
			{!readOnly && <AnimeInfoSaveBar animeId={anime.id} />}
		</AnimeInfoFormContext>
	);
}

function UserSynonymsField({
	id,
	defaultTitles,
	value,
	onChange,
	errors,
}: {
	id: string;
	defaultTitles: string[];
	value: string;
	onChange: (next: string) => void;
	errors?: Array<{ message?: string } | undefined>;
}) {
	const { t } = useTranslation();
	const [draft, setDraft] = useState("");
	const userTitles = splitTitleList(value);
	const blocked = new Set([...defaultTitles, ...userTitles].map((title) => title.toLowerCase()));

	const addDraft = () => {
		const title = draft.trim();
		setDraft("");
		if (!title || blocked.has(title.toLowerCase())) {
			return;
		}
		onChange(joinTitleList([...userTitles, title]));
	};

	return (
		<div className='flex flex-col gap-2'>
			{defaultTitles.length > 0 ? (
				<div className='flex flex-wrap gap-1'>
					{defaultTitles.map((title) => (
						<Badge key={title} variant='secondary' className='h-auto max-w-full whitespace-normal select-text'>
							{title}
						</Badge>
					))}
				</div>
			) : null}
			{userTitles.length > 0 ? (
				<div className='flex flex-wrap gap-1'>
					{userTitles.map((title) => (
						<Badge key={title} variant='outline' className='h-auto max-w-full pr-0.5 whitespace-normal select-text'>
							{title}
							<Button
								type='button'
								variant='ghost'
								size='icon-xs'
								className='rounded-full'
								aria-label={t("anime.removeTitle", { title })}
								onClick={() => {
									onChange(joinTitleList(userTitles.filter((item) => item !== title)));
								}}>
								<XIcon />
							</Button>
						</Badge>
					))}
				</div>
			) : null}
			<InputGroup>
				<InputGroupInput
					id={id}
					value={draft}
					placeholder={t("anime.addMatchingTitle")}
					onChange={(event) => {
						setDraft(event.target.value);
					}}
					onKeyDown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							addDraft();
						}
					}}
				/>
				<InputGroupAddon align='inline-end'>
					<InputGroupButton size='icon-xs' aria-label={t("anime.addAlternativeTitle")} onClick={addDraft}>
						<PlusIcon />
					</InputGroupButton>
				</InputGroupAddon>
			</InputGroup>
			<FieldDescription>{t("anime.synonymsHint")}</FieldDescription>
			<FieldError errors={errors} />
		</div>
	);
}

function AnimeInfoSaveBar({ animeId }: { animeId: number }) {
	const { t } = useTranslation();
	const { form, defaultValues, resetTo, serverError, setServerError } = useAnimeInfoForm();
	const isSubmitting = useStore(form.store, (state) => state.isSubmitting);
	const values = useStore(form.store, (state) => state.values);
	const utils = trpc.useUtils();
	const saveEntry = trpc.anilist.saveEntry.useMutation();
	const setLocal = trpc.anime.setLocal.useMutation();
	const changeCount = dirtyFields(values, defaultValues).length;
	const isDirty = changeCount > 0;
	const pending = isSubmitting || saveEntry.isPending || setLocal.isPending;
	const open = isDirty || Boolean(serverError) || pending;

	return (
		<SaveBar open={open} variant='docked' className='mx-4'>
			<Badge variant={serverError ? "destructive" : "secondary"} className='shrink-0'>
				<CircleAlertIcon data-icon='inline-start' />
				{changeCount}
			</Badge>
			<div className='flex min-w-0 flex-1 flex-col gap-0.5'>
				<p className='truncate text-sm font-medium'>{serverError ? t("anime.couldNotSave") : t("anime.unsavedChange", { count: changeCount })}</p>
				<FieldError errors={serverError ? [{ message: serverError }] : undefined} />
			</div>
			<div className='flex shrink-0 items-center gap-2'>
				<Button
					variant='ghost'
					type='button'
					disabled={pending}
					onClick={() => {
						setServerError(null);
						form.reset();
					}}>
					{t("common.discard")}
				</Button>
				<Button
					type='button'
					loading={pending}
					disabled={!isDirty}
					onClick={() => {
						setServerError(null);
						void form.handleSubmit({
							onValid: async (data) => {
								try {
									// only edited fields: the tracker may have moved progress since the dialog opened
									const dirty = new Set<string>(dirtyFields(values, defaultValues));
									const has = (...keys: string[]) => keys.some((key) => dirty.has(key));
									if (has("status", "progress", "notes", "rewatching", "score", "timesRewatched", "dateStarted", "dateCompleted")) {
										await saveEntry.mutateAsync({
											animeId,
											...(has("status") && { status: data.status }),
											...(has("progress") && { progress: data.progress }),
											...(has("notes") && { notes: data.notes }),
											...(has("rewatching") && { rewatching: data.rewatching }),
											...(has("score") && { score: data.score ?? null }),
											...(has("timesRewatched") && { timesRewatched: data.timesRewatched }),
											...(has("dateStarted") && { dateStarted: data.dateStarted }),
											...(has("dateCompleted") && { dateCompleted: data.dateCompleted }),
										});
									}
									if (has("folder", "fansub", "userSynonyms")) {
										await setLocal.mutateAsync({
											id: animeId,
											folder: data.folder,
											fansub: data.fansub,
											userSynonyms: data.userSynonyms,
										});
									}
									resetTo({
										...data,
										dateStarted: data.dateStarted ?? "",
										dateCompleted: data.dateCompleted ?? "",
									});
									void invalidateAnimeQueries(utils, "entrySaved", animeId);
								} catch (error) {
									setServerError(error instanceof Error ? error.message : t("anime.couldNotSaveEntry"));
								}
							},
						});
					}}>
					{t("common.save")}
				</Button>
			</div>
		</SaveBar>
	);
}

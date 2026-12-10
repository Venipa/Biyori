import { t, useTranslation } from "@biyori/translations/react";
import { zodResolver } from "@hookform/resolvers/zod";
import type { inferRouterOutputs } from "@trpc/server";
import { CheckIcon, CircleAlertIcon, FolderOpen, PencilIcon, PlayIcon, PlusIcon, RefreshCwIcon, XIcon } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { Controller, FormProvider, useForm, useFormContext, useFormState, useWatch } from "react-hook-form";
import AniDBIcon from "@/assets/anidb.png";
import AnilistIcon from "@/assets/anilist.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { Image } from "@/components/ui/image";
import { desktopRpc } from "@/desktop-rpc";
import { formatScore } from "@/lib/anilist-score";
import { titleStrings } from "@/lib/anime-titles";
import { type AnimeInfoFormInput, type AnimeInfoFormValues, animeInfoFormSchema } from "@/lib/schemas/anime-list-entry";
import { joinTitleList, splitTitleList } from "@/lib/split-title-list";
import type { AnimeInfoTab } from "@/mainview/components/anime-list-view";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { EpisodeCountInput } from "@/mainview/components/app/anime/episode-count-input";
import { AnimeListAction, AnimeListStatusSelect, listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { AnimeInfoBackHistory } from "@/mainview/components/app/anime-info/back-history";
import { AnimeEpisodesTab } from "@/mainview/components/app/anime-info/episodes-tab";
import { AnimeOverview } from "@/mainview/components/app/anime-info/overview";
import { AnimeInfoPoster } from "@/mainview/components/app/anime-info/poster";
import { RelatedMediaSection } from "@/mainview/components/app/anime-info/related-media";
import { AnimeScoreFields } from "@/mainview/components/app/anime-info/score-control";
import { AnimeInfoSheetPeek } from "@/mainview/components/app/anime-info/sheet-peek";
import { AnimeStatusNotice } from "@/mainview/components/app/anime-info/status-notice";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { SaveBar } from "@/mainview/components/app/shared/save-bar";
import { type AccountService, serviceAnimeUrl, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { DateField } from "@/mainview/components/ui/date-field";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from "@/mainview/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { Hint } from "@/mainview/components/ui/hint";
import { Input } from "@/mainview/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/mainview/components/ui/input-group";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Textarea } from "@/mainview/components/ui/textarea";
import { useAnilistScoreFormat } from "@/mainview/lib/anilist-score-format";
import { type AnimeInfoFrame, visibleAnimeInfoSheets } from "@/mainview/lib/anime-info-stack";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { pickLibraryFolderPath } from "@/mainview/lib/library-folder";
import { getNeighborAnimeId } from "@/mainview/lib/selected-anime";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";
import { type ListStatus, listStatusSchema } from "@/shared/list";

/** ids belong to the active service; other sites get a title search */
function posterExternalLinks(id: number, title: string, service: AccountService): Array<{ label: string; short: string; url: string; icon?: React.ReactNode }> {
	const q = encodeURIComponent(title);
	return [
		{
			label: t("anime.anilist"),
			short: t("anime.shortAl"),
			url: service === "anilist" ? serviceAnimeUrl(service, id) : `https://anilist.co/search/anime?search=${q}`,
			icon: <AnilistIcon className='size-4' />,
		},
		{
			label: t("anime.myAnimeList"),
			short: t("anime.shortMal"),
			url: service === "myanimelist" ? serviceAnimeUrl(service, id) : `https://myanimelist.net/anime.php?q=${q}`,
			icon: <MyAnimeListIcon className='size-4' />,
		},
		{
			label: t("anime.anidb"),
			short: t("anime.shortAdb"),
			url: `https://anidb.net/anime/?adb.search=${q}`,
			icon: <Image src={AniDBIcon} alt={t("anime.anidb")} className='size-6' />,
		},
	];
}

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
				className='flex max-w-3xl flex-col items-stretch justify-start gap-0 overflow-hidden rounded-none p-0 sm:max-w-4xl'
				underlay={
					<div className='pointer-events-none fixed top-8 right-0 bottom-0 left-0 z-50 mx-auto w-full max-w-3xl sm:max-w-4xl'>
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
	const form = useFormContext<AnimeInfoFormInput, unknown, AnimeInfoFormValues>();
	const [progress, score, status] = useWatch({ control: form.control, name: ["progress", "score", "status"] });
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
	const form = useFormContext<AnimeInfoFormInput, unknown, AnimeInfoFormValues>();
	const { dirtyFields, errors } = useFormState({ control: form.control });
	const [timesRewatchedValue, notesValue, folderValue, fansubValue, synonymsValue] = useWatch({
		control: form.control,
		name: ["timesRewatched", "notes", "folder", "fansub", "userSynonyms"],
	});
	const notes = String(notesValue ?? "");
	const folder = String(folderValue ?? "");
	const fansub = String(fansubValue ?? "");
	const timesRewatched = Number(timesRewatchedValue);
	const [editing, setEditing] = useState<EditField | null>(null);
	const baseId = useId();
	const parsedStatus = listStatusSchema.safeParse(anime.status);
	const episodeMax = anime.episodes > 0 ? anime.episodes : 9999;
	const none = <span className='text-muted-foreground'>-</span>;
	const row = (field: EditField) => ({
		htmlFor: `${baseId}-${field}`,
		editing: editing === field,
		dirty: Boolean(dirtyFields[field]),
		onEdit: () => setEditing(field),
		onDone: () => setEditing(null),
	});
	const userTitles = splitTitleList(String(synonymsValue ?? ""));

	return (
		<div className='flex flex-col gap-0.5 pr-3 pb-3'>
			<Controller
				control={form.control}
				name='progress'
				render={({ field, fieldState }) => (
					<EditRow
						{...row("progress")}
						label={t("anime.episodesWatched")}
						align='start'
						invalid={fieldState.invalid}
						errors={[fieldState.error]}
						display={
							<span className='tabular-nums'>
								{t("anime.progressOf", { progress: typeof field.value === "number" ? field.value : 0, total: anime.episodes > 0 ? anime.episodes : t("seasons.unknownMark") })}
							</span>
						}>
						<EpisodeCountInput
							id={`${baseId}-progress`}
							value={typeof field.value === "number" ? field.value : 0}
							max={episodeMax}
							total={anime.episodes}
							invalid={fieldState.invalid}
							onBlur={field.onBlur}
							onChange={field.onChange}
						/>
					</EditRow>
				)}
			/>
			<Controller
				control={form.control}
				name='score'
				render={({ field, fieldState }) => (
					<EditRow
						{...row("score")}
						label={t("anime.score")}
						invalid={fieldState.invalid}
						errors={[fieldState.error]}
						display={typeof field.value === "number" && field.value > 0 ? formatScore(field.value, scoreFormat) : none}>
						<div className='flex items-center gap-2'>
							<div className='min-w-0 flex-1'>
								<AnimeScoreFields
									id={`${baseId}-score`}
									raw={typeof field.value === "number" && field.value > 0 ? field.value : null}
									format={scoreFormat}
									onChange={field.onChange}
								/>
							</div>
							<Button
								type='button'
								variant='ghost'
								size='icon'
								aria-label={t("anime.clearScore")}
								disabled={!(typeof field.value === "number" && field.value > 0)}
								onClick={() => {
									field.onChange(null);
								}}>
								<XIcon />
							</Button>
						</div>
					</EditRow>
				)}
			/>
			<Controller
				control={form.control}
				name='rewatching'
				render={({ field }) => (
					<EditRow {...row("rewatching")} label={t("anime.rewatching")} display={field.value ? t("anime.yes") : t("anime.no")}>
						<Checkbox
							id={`${baseId}-rewatching`}
							checked={Boolean(field.value)}
							onCheckedChange={(checked) => {
								const on = checked === true;
								field.onChange(on);
								if (on) {
									form.setValue("status", "Currently watching", { shouldDirty: true });
									if (parsedStatus.success && parsedStatus.data === "Completed" && anime.episodes > 0 && form.getValues("progress") === anime.episodes) {
										form.setValue("progress", 0, {
											shouldDirty: true,
										});
									}
									return;
								}
								if (parsedStatus.success) {
									form.setValue("status", parsedStatus.data, {
										shouldDirty: true,
									});
								}
								if (form.getValues("progress") === 0) {
									form.setValue("progress", anime.episodesWatched ?? 0, { shouldDirty: true });
								}
							}}
						/>
					</EditRow>
				)}
			/>
			<EditRow
				{...row("timesRewatched")}
				label={t("anime.timesRewatched")}
				errors={[errors.timesRewatched]}
				display={<span className='tabular-nums'>{Number.isFinite(timesRewatched) ? timesRewatched : 0}</span>}>
				<Input
					id={`${baseId}-timesRewatched`}
					className='w-20'
					type='number'
					min={0}
					{...form.register("timesRewatched", {
						valueAsNumber: true,
					})}
				/>
			</EditRow>
			<Controller
				control={form.control}
				name='dateStarted'
				render={({ field, fieldState }) => (
					<EditRow {...row("dateStarted")} label={t("anime.started")} invalid={fieldState.invalid} errors={[fieldState.error]} display={formatDay(field.value) ?? none}>
						<DateField id={`${baseId}-dateStarted`} value={field.value ?? ""} invalid={fieldState.invalid} onBlur={field.onBlur} onChange={field.onChange} />
					</EditRow>
				)}
			/>
			<Controller
				control={form.control}
				name='dateCompleted'
				render={({ field, fieldState }) => (
					<EditRow {...row("dateCompleted")} label={t("anime.finished")} invalid={fieldState.invalid} errors={[fieldState.error]} display={formatDay(field.value) ?? none}>
						<DateField id={`${baseId}-dateCompleted`} value={field.value ?? ""} invalid={fieldState.invalid} onBlur={field.onBlur} onChange={field.onChange} />
					</EditRow>
				)}
			/>
			<EditRow
				{...row("notes")}
				label={t("anime.notes")}
				align='start'
				errors={[errors.notes]}
				displayClassName='line-clamp-3 whitespace-pre-line'
				display={notes.trim() ? notes : <span className='text-muted-foreground'>{t("anime.addNote")}</span>}>
				<Textarea id={`${baseId}-notes`} {...form.register("notes")} />
			</EditRow>
			<h3 className='mt-3 mb-1 text-sm font-semibold'>{t("anime.matching")}</h3>
			<Controller
				name='userSynonyms'
				control={form.control}
				render={({ field, fieldState }) => (
					<EditRow
						{...row("userSynonyms")}
						label={t("anime.alternativeTitles")}
						align='start'
						invalid={fieldState.invalid}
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
							value={field.value}
							onChange={field.onChange}
							error={fieldState.error}
						/>
					</EditRow>
				)}
			/>
			<EditRow {...row("folder")} label={t("anime.folder")} errors={[errors.folder]} display={folder.trim() ? <span title={folder}>{folder}</span> : none}>
				<AnimeFolderInput id={`${baseId}-folder`} />
			</EditRow>
			<EditRow {...row("fansub")} label={t("anime.fansubGroup")} errors={[errors.fansub]} display={fansub.trim() ? fansub : none}>
				<Input id={`${baseId}-fansub`} {...form.register("fansub")} />
			</EditRow>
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

function AnimeFolderInput({ id }: { id: string }) {
	const { t } = useTranslation();
	const form = useFormContext<AnimeInfoFormInput, unknown, AnimeInfoFormValues>();
	const scanFolder = trpc.library.scanFolder.useMutation();
	const folder = useWatch({ control: form.control, name: "folder" });
	const path = folder.trim();

	const scanIfPresent = (next: string) => {
		const normalized = next.trim();
		if (normalized.length === 0) {
			return;
		}
		void scanFolder.mutateAsync({ path: normalized });
	};

	return (
		<InputGroup>
			<InputGroupInput id={id} {...form.register("folder")} />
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
							form.setValue("folder", picked, { shouldDirty: true });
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
	const form = useForm<AnimeInfoFormInput, unknown, AnimeInfoFormValues>({
		resolver: zodResolver(animeInfoFormSchema),
		defaultValues: {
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
		},
	});
	const setListStatus = (onChange: (value: ListStatus) => void, value: ListStatus) => {
		onChange(value);
		if (value === "Completed" && anime.episodes > 0) {
			form.setValue("progress", anime.episodes, { shouldDirty: true });
		}
	};

	return (
		<FormProvider {...form}>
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
						<div className='grid grid-cols-2 md:grid-cols-3 gap-1'>
							{posterExternalLinks(anime.id, anime.title, service).map((link) => (
								<Button
									key={link.label}
									type='button'
									variant='outline'
									title={link.label}
									aria-label={link.label}
									onClick={() => {
										void desktopRpc.request.openExternal({ url: link.url });
									}}>
									{link.icon ? link.icon : <span className='text-[10px] font-semibold'>{link.short}</span>}
								</Button>
							))}
						</div>
						{readOnly ? (
							<AnimeListAction mediaId={anime.id} onAdded={onAdded} />
						) : (
							<Controller
								control={form.control}
								name='status'
								render={({ field }) => (
									<AnimeListStatusSelect
										value={field.value}
										aria-label={t("anime.listStatus")}
										onValueChange={(value) => {
											setListStatus(field.onChange, value);
										}}
									/>
								)}
							/>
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
		</FormProvider>
	);
}

function UserSynonymsField({
	id,
	defaultTitles,
	value,
	onChange,
	error,
}: {
	id: string;
	defaultTitles: string[];
	value: string;
	onChange: (next: string) => void;
	error?: { message?: string };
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
			<FieldError errors={[error]} />
		</div>
	);
}

function AnimeInfoSaveBar({ animeId }: { animeId: number }) {
	const { t } = useTranslation();
	const form = useFormContext<AnimeInfoFormInput, unknown, AnimeInfoFormValues>();
	const { isDirty, isSubmitting, errors, dirtyFields } = useFormState({
		control: form.control,
	});
	const utils = trpc.useUtils();
	const saveEntry = trpc.anilist.saveEntry.useMutation();
	const setLocal = trpc.anime.setLocal.useMutation();
	const changeCount = Object.keys(dirtyFields).length;
	const serverError = errors.root?.serverError;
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
				<FieldError errors={[serverError]} />
			</div>
			<div className='flex shrink-0 items-center gap-2'>
				<Button
					variant='ghost'
					type='button'
					disabled={pending}
					onClick={() => {
						form.clearErrors("root.serverError");
						form.reset();
					}}>
					{t("common.discard")}
				</Button>
				<Button
					type='button'
					loading={pending}
					disabled={!isDirty}
					onClick={() => {
						void form.handleSubmit(async (data) => {
							try {
								await saveEntry.mutateAsync({
									animeId,
									status: data.status,
									progress: data.progress,
									notes: data.notes,
									rewatching: data.rewatching,
									score: data.score ?? null,
									timesRewatched: data.timesRewatched,
									dateStarted: data.dateStarted,
									dateCompleted: data.dateCompleted,
								});
								await setLocal.mutateAsync({
									id: animeId,
									folder: data.folder,
									fansub: data.fansub,
									userSynonyms: data.userSynonyms,
								});
								form.reset({
									...data,
									dateStarted: data.dateStarted ?? "",
									dateCompleted: data.dateCompleted ?? "",
								});
								void invalidateAnimeQueries(utils, "entrySaved", animeId);
							} catch (error) {
								form.setError("root.serverError", {
									message: error instanceof Error ? error.message : t("anime.couldNotSaveEntry"),
								});
							}
						})();
					}}>
					{t("common.save")}
				</Button>
			</div>
		</SaveBar>
	);
}

import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useBlocker } from "@tanstack/react-router";
import type { inferRouterOutputs } from "@trpc/server";
import { CheckIcon, EllipsisIcon, ExternalLinkIcon, FolderOpen, LinkIcon, MinusIcon, PencilIcon, PlayIcon, PlusIcon, RefreshCwIcon, XIcon } from "lucide-react";
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import AnilistIcon from "@/assets/anilist.svg?react";
import KitsuIcon from "@/assets/kitsu.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { desktopRpc } from "@/desktop-rpc";
import { titleStrings } from "@/lib/anime-titles";
import { shownFolder } from "@/lib/episode-files";
import type { AnimeInfoFormInput } from "@/lib/schemas/anime-list-entry";
import { joinTitleList, splitTitleList } from "@/lib/split-title-list";
import { orderTitleSections, type TitleSectionId } from "@/lib/title-sections";
import type { AnimeInfoTab } from "@/mainview/components/anime-list-view";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { AnimeListAction, AnimeListStatusSelect } from "@/mainview/components/app/anime/list-action";
import { AnimeInfoBackHistory } from "@/mainview/components/app/anime-info/back-history";
import { LoadError } from "@/mainview/components/app/anime-info/community/comments";
import { CastSection, StaffSection } from "@/mainview/components/app/anime-info/community/people";
import { CommunityReader, type ReaderTarget } from "@/mainview/components/app/anime-info/community/reader";
import {
	FollowingSection,
	RecommendedSection,
	ReviewsSection,
	STATUS_DOT,
	StatsSection,
	ThreadsSection,
	useCommunityOverview,
} from "@/mainview/components/app/anime-info/community/sections";
import { AnimeEpisodeRows } from "@/mainview/components/app/anime-info/episode-rows";
import {
	AnimeInfoFormContext,
	committedValues,
	dirtyFields,
	type EditField,
	followSaved,
	useAnimeInfoForm,
	useAnimeInfoFormApi,
} from "@/mainview/components/app/anime-info/info-form";
import { externalItems, externalLabel, externalUrl } from "@/mainview/components/app/anime-info/item-commands";
import { AnimeAltTitles, AnimeOverview, SeasonLink } from "@/mainview/components/app/anime-info/overview";
import { AnimeInfoPoster } from "@/mainview/components/app/anime-info/poster";
import { RelatedMediaSection } from "@/mainview/components/app/anime-info/related-media";
import { AnimeScorePopover } from "@/mainview/components/app/anime-info/score-control";
import { AnimeStatusNotice } from "@/mainview/components/app/anime-info/status-notice";
import { ChevronScroller } from "@/mainview/components/app/shared/chevron-scroller";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { SaveBar, SaveBarActions, SaveBarChanges, SaveBarSaveHint, SaveBarStatus } from "@/mainview/components/app/shared/save-bar";
import { serviceAnimeUrl, serviceLabel, serviceMangaUrl, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/mainview/components/ui/alert-dialog";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { DateField } from "@/mainview/components/ui/date-field";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { Hint } from "@/mainview/components/ui/hint";
import { Input } from "@/mainview/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/mainview/components/ui/input-group";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/mainview/components/ui/select";
import { Spinner } from "@/mainview/components/ui/spinner";
import { Textarea } from "@/mainview/components/ui/textarea";
import { airingStatusLabel } from "@/mainview/lib/anime-airing-notice";
import { addAnimeInfoLeaveGuard } from "@/mainview/lib/anime-info-nav";
import type { AnimeInfoFrame } from "@/mainview/lib/anime-info-stack";
import { animeTypeLabel } from "@/mainview/lib/anime-list-filter";
import { useTitleScrollReturn } from "@/mainview/lib/entity-nav";
import { type InputField, numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";
import { invalidateAnimeQueries } from "@/mainview/lib/invalidate-anime";
import { pickLibraryFolderPath } from "@/mainview/lib/library-folder";
import { isPopupOpen } from "@/mainview/lib/open-popup";
import { getNeighborAnimeId } from "@/mainview/lib/selected-anime";
import { matchesShortcut, SHORTCUTS } from "@/mainview/lib/shortcut";
import { holdUnsaved } from "@/mainview/lib/unsaved-forms";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";
import { type ListStatus, listStatusSchema } from "@/shared/list";

/** Open popups own Escape and arrow keys; the page waits until they close. */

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
const SERVICE_LINK_KIND = { anilist: "anilist", myanimelist: "mal", kitsu: "kitsu" } as const;
const MORE_LINK_KINDS = externalItems.map((item) => item.kind).filter((kind) => !(POSTER_LINK_KINDS as readonly string[]).includes(kind));

type AnimeDetail = NonNullable<inferRouterOutputs<AppRouter>["anime"]["byId"]>;
const EMPTY_HISTORY: AnimeInfoFrame[] = [];

function toDateInput(value: string | null | undefined): string {
	if (!value) {
		return "";
	}
	return value.slice(0, 10);
}

function savedFormValues(anime: AnimeDetail): AnimeInfoFormInput {
	return {
		status: listStatusSchema.catch("Plan to watch").parse(anime.status),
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
	};
}

/** Title page over the main content area: the page under it stays mounted, so leaving restores its scroll. */
export function AnimeTitlePage({
	anime,
	ensureError,
	infoTab,
	onNavigate,
	onBackTo,
	onClose,
	history = EMPTY_HISTORY,
	book,
}: {
	anime: AnimeDetail | null;
	/** a manga or novel: read-only, only the overview and related */
	book?: BookCounts;
	/** a string shows as an error line; a node (a rich hint) shows as is */
	ensureError?: React.ReactNode;
	infoTab?: AnimeInfoTab;
	onNavigate?: (id: number) => void;
	onBackTo?: (index: number) => void;
	onClose: () => void;
	history?: AnimeInfoFrame[];
}) {
	const { t } = useTranslation();
	const keys = useRef({ history, onBackTo, onClose, onNavigate, id: anime?.id });
	keys.current = { history, onBackTo, onClose, onNavigate, id: anime?.id };

	// Escape steps back like the back chip (mouse and Alt+Left go through browser history in the shell); inline editors and popups get Escape first
	useEffect(() => {
		const goBack = () => {
			const { history: frames, onBackTo: backTo, onClose: close } = keys.current;
			if (frames.length > 0 && backTo) {
				backTo(frames.length - 1);
				return;
			}
			close();
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.defaultPrevented || isPopupOpen()) {
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				goBack();
				return;
			}
			if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || event.altKey || event.ctrlKey || event.metaKey) {
				return;
			}
			const target = event.target;
			if (target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable=true], [role=slider]")) {
				return;
			}
			const { id, onNavigate: navigateTo } = keys.current;
			const nextId = id == null ? undefined : getNeighborAnimeId(id, event.key === "ArrowRight" ? 1 : -1);
			if (nextId && navigateTo) {
				event.preventDefault();
				navigateTo(nextId);
			}
		};
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
		};
	}, []);

	return (
		<div className='absolute inset-0 z-20 flex bg-background' role='region' aria-label={anime?.title ?? t("anime.animeInformation")}>
			{anime ? (
				<PanelBoundary>
					<AnimeInfoBody
						key={anime.id}
						anime={anime}
						infoTab={infoTab ?? "main"}
						readOnly={book != null || !anime.onList}
						book={book}
						history={history}
						onBackTo={onBackTo}
						onClose={onClose}
						onAdded={(id) => {
							onNavigate?.(id);
						}}
					/>
				</PanelBoundary>
			) : (
				<div className='flex flex-col items-start gap-3 p-6'>
					<AnimeInfoBackHistory history={history} onBackTo={(index) => onBackTo?.(index)} onClose={onClose} />
					{typeof ensureError === "string" ? <p className='text-sm text-destructive'>{ensureError}</p> : (ensureError ?? <Spinner size='sm' />)}
				</div>
			)}
		</div>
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
	onCancel,
	action,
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
	/** Enter or ✓: keep the draft */
	onDone: () => void;
	/** Escape: drop the draft */
	onCancel: () => void;
	/** a button beside the read row, outside its edit button */
	action?: React.ReactNode;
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
			<div className='-mx-2 flex items-center gap-1'>
				<button
					type='button'
					onClick={onEdit}
					className={cn(
						"group relative min-w-0 flex-1 grid min-h-11 grid-cols-[7.5rem_minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
						action && "grid-cols-[7.5rem_minmax(0,1fr)]",
					)}>
					<span className='flex items-center gap-1.5 text-muted-foreground'>
						{label}
						{dirty ? <span className='size-1.5 rounded-full bg-primary' aria-hidden /> : null}
					</span>
					{/* beside an action the pencil lies over the end of the text, which a mask slides in to fade: its own column would leave a gap while hidden */}
					<span
						className={cn(
							"min-w-0 truncate",
							action &&
								"mask-[linear-gradient(to_left,transparent_1.25rem,black_2.5rem)] mask-size-[calc(100%+2.5rem)_100%] mask-left mask-no-repeat transition-[mask-position] motion-reduce:transition-none group-hover:mask-right group-focus-visible:mask-right",
							displayClassName,
						)}>
						{display}
					</span>
					<PencilIcon
						className={cn("size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100", action && "absolute right-2")}
					/>
				</button>
				{action}
			</div>
		);
	}
	return (
		<div
			ref={editorRef}
			className='-mx-2 flex min-h-11 flex-col justify-center rounded-md bg-muted/40 px-2 py-1'
			onKeyDown={(event) => {
				// a select or calendar popup (portaled, but its keys bubble here) and inputs with their own Enter go first
				if (event.defaultPrevented || isPopupOpen()) {
					return;
				}
				if (event.key === "Escape") {
					event.stopPropagation();
					onCancel();
					return;
				}
				const target = event.target as HTMLElement;
				const multiline = target instanceof HTMLTextAreaElement;
				if (event.key === "Enter" && !target.closest("button, [role=combobox]") && (!multiline || matchesShortcut(event, SHORTCUTS.saveNote))) {
					event.preventDefault();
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
	const { form, defaultValues, editing, setEditing, cancelEditing } = useAnimeInfoForm();
	const values = useStore(form.store, (state) => state.values);
	const dirty = dirtyFields(values, defaultValues);
	const notes = String(values.notes ?? "");
	const timesRewatched = Number(values.timesRewatched);
	const baseId = useId();
	const parsedStatus = listStatusSchema.safeParse(anime.status);
	const none = <span className='text-muted-foreground'>-</span>;
	const row = (field: EditField) => ({
		htmlFor: `${baseId}-${field}`,
		editing: editing === field,
		dirty: dirty.includes(field),
		onEdit: () => setEditing(field),
		onDone: () => setEditing(null),
		onCancel: cancelEditing,
	});

	return (
		<div className='flex flex-col gap-0.5'>
			<form.Field name='rewatching'>
				{(field) => (
					<EditRow {...row("rewatching")} label={t("anime.rewatching")} display={field.state.value ? t("anime.yes") : t("anime.no")}>
						<Select
							value={field.state.value ? "yes" : "no"}
							items={{ yes: t("anime.yes"), no: t("anime.no") }}
							onValueChange={(next) => {
								const on = next === "yes";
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
							}}>
							<SelectTrigger id={`${baseId}-rewatching`} className='w-28'>
								<SelectValue />
							</SelectTrigger>
							<SelectContent alignItemWithTrigger={false} align='start'>
								<SelectItem value='yes'>{t("anime.yes")}</SelectItem>
								<SelectItem value='no'>{t("anime.no")}</SelectItem>
							</SelectContent>
						</Select>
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
		</div>
	);
}

/** Matching fields of the entry (titles, folder, fansub) for the title page's Matching section. */
function MatchingRows({ anime }: { anime: AnimeDetail }) {
	const { t } = useTranslation();
	const { form, defaultValues, editing, setEditing, cancelEditing } = useAnimeInfoForm();
	const values = useStore(form.store, (state) => state.values);
	const dirty = dirtyFields(values, defaultValues);
	const savedFolder = String(values.folder ?? "").trim();
	const files = trpc.library.episodeFiles.useQuery({ animeId: anime.id });
	const filesFolder = shownFolder("", files.data ?? []);
	const folder = savedFolder || (dirty.includes("folder") ? "" : filesFolder);
	const fansub = String(values.fansub ?? "");
	const baseId = useId();
	const none = <span className='text-muted-foreground'>-</span>;
	const row = (field: EditField) => ({
		htmlFor: `${baseId}-${field}`,
		editing: editing === field,
		dirty: dirty.includes(field),
		onEdit: () => setEditing(field),
		onDone: () => setEditing(null),
		onCancel: cancelEditing,
	});
	const userTitles = splitTitleList(String(values.userSynonyms ?? ""));

	return (
		<div className='flex max-w-xl flex-col gap-0.5'>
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
					<EditRow
						{...row("folder")}
						label={t("anime.folder")}
						errors={field.state.meta.errors}
						display={folder ? <span title={folder}>{folder}</span> : none}
						action={
							// an unsaved folder isn't known to the app yet
							folder && !dirty.includes("folder") ? (
								<Hint content={t("anime.openFolder")}>
									<Button type='button' variant='ghost' size='icon-sm' aria-label={t("anime.openFolder")} onClick={() => void desktopRpc.request.openPath({ path: folder })}>
										<FolderOpen />
									</Button>
								</Hint>
							) : null
						}>
						<AnimeFolderInput id={`${baseId}-folder`} field={field} placeholder={filesFolder} />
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
			className={cn("grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-1", align === "start" ? "items-start" : "items-center")}>
			<FieldLabel htmlFor={htmlFor} className={cn("font-normal text-muted-foreground", align === "start" && "pt-2")}>
				{label}
			</FieldLabel>
			<div className='min-w-0'>{children}</div>
			<FieldError className='col-start-2' errors={errors} />
		</Field>
	);
}

function AnimeFolderInput({ id, field, placeholder }: { id: string; field: InputField<string>; placeholder: string }) {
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
			<InputGroupInput id={id} placeholder={placeholder} {...textInputProps(field)} />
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
	onClose,
	history,
	book,
}: {
	anime: AnimeDetail;
	infoTab: AnimeInfoTab;
	readOnly?: boolean;
	book?: BookCounts;
	onAdded?: (id: number) => void;
	onBackTo?: (index: number) => void;
	onClose: () => void;
	history: AnimeInfoFrame[];
}) {
	const service = useActiveService();
	const { t } = useTranslation();
	// held in state: useForm re-applies its options every render, so a literal would undo reset(saved)
	const [defaultValues, setDefaultValues] = useState(() => savedFormValues(anime));
	const [serverError, setServerError] = useState<string | null>(null);
	const [edit, setEdit] = useState<{ field: EditField; before: unknown } | null>(null);
	const editing = edit?.field ?? null;
	const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
	const form = useAnimeInfoFormApi(defaultValues);
	const submitting = useStore(form.store, (state) => state.isSubmitting);
	const followed = useRef(anime);
	useLayoutEffect(() => {
		// a running save resets the form to what it sent; follow after it
		if (submitting || followed.current === anime) {
			return;
		}
		followed.current = anime;
		const saved = savedFormValues(anime);
		followSaved(form, defaultValues, saved);
		setDefaultValues(saved);
		// cancelling an open editor goes back to the newer value too
		setEdit((open) => (open && Object.is(open.before, defaultValues[open.field]) ? { ...open, before: saved[open.field] } : open));
	}, [anime, submitting, form, defaultValues]);
	const setEditing = (field: EditField | null) => setEdit(field ? { field, before: form.getFieldValue(field) } : null);
	const cancelEditing = () => {
		if (edit) {
			form.setFieldValue(edit.field, edit.before as never);
		}
		setEdit(null);
	};
	const files = trpc.library.episodeFiles.useQuery({ animeId: anime.id });
	const filesInLibrary = new Set((files.data ?? []).map((file) => file.episode)).size;
	const setListStatus = (onChange: (value: ListStatus) => void, value: ListStatus) => {
		onChange(value);
		if (value === "Completed" && anime.episodes > 0) {
			form.setFieldValue("progress", anime.episodes);
		}
	};
	const meta: ReactNode[] = [
		anime.type ? animeTypeLabel(anime.type) : "",
		anime.season ? <SeasonLink key='season' label={anime.season} className='tracking-[inherit] uppercase hover:text-foreground' /> : "",
		anime.producers[0] ?? "",
		anime.airingStatus ? airingStatusLabel(anime.airingStatus) : "",
	]
		.filter(Boolean)
		.flatMap((part, index) => (index === 0 ? [part] : [" · ", part]));
	const seen = new Set([anime.title.toLowerCase()]);
	const subtitles = [anime.titles?.english, anime.titles?.native].filter((title): title is string => {
		const key = title?.trim().toLowerCase();
		if (!key || seen.has(key)) {
			return false;
		}
		seen.add(key);
		return true;
	});
	const account = trpc.account.status.useQuery().data;
	const hasCommunity = !book && account?.service === "anilist" && account.connected;
	const settings = trpc.settings.get.useQuery().data;
	const shown = (id: TitleSectionId) => !settings?.hiddenTitleSections.includes(id);
	// AniList's rate limit is low: nothing is requested for sections that are all hidden. The first request goes out anyway: the Overview's studios come from it
	const wantOverview = hasCommunity && (shown("cast") || shown("staff") || shown("stats"));
	const wantSocial = hasCommunity && (shown("recommended") || shown("following") || shown("reviews") || shown("threads"));
	const community = useCommunityOverview(anime.id, { overview: hasCommunity, social: wantSocial });
	const [readerTarget, setReaderTarget] = useState<ReaderTarget | null>(null);
	const { overview, social } = community;
	// a failed load shows once: in Stats, or in Reviews when only the second request failed; its other sections step aside. Those two show the error even when hidden. A failed refresh keeps what is shown
	const communityFailed = wantOverview && community.overviewError != null && !overview;
	const showCommunity = wantOverview && !communityFailed;
	const socialFailed = wantSocial && community.socialError != null && !social;
	const showStats = communityFailed || (hasCommunity && shown("stats"));
	const showReviews = socialFailed ? !communityFailed : hasCommunity && shown("reviews");
	const showThreads = hasCommunity && !socialFailed && shown("threads");
	const showCast = showCommunity && shown("cast") && (!overview || overview.cast.items.length > 0);
	const showStaff = showCommunity && shown("staff") && (!overview || overview.staff.items.length > 0);
	const showFollowing = hasCommunity && !socialFailed && shown("following") && (!social || social.following.items.length > 0);
	const showRecommended = hasCommunity && !socialFailed && shown("recommended") && (!social || social.recommendations.length > 0);
	const from = { title: anime.title, coverUrl: anime.coverUrl, season: anime.season };
	const showRelated = anime.related.length > 0 && shown("related");
	const parts: Record<TitleSectionId, TitlePart | null> = {
		entry: book
			? null
			: {
					label: t("anime.myEntry"),
					aside: <span className='text-xs text-muted-foreground'>{serviceLabel(service)}</span>,
					body: readOnly ? (
						<p className='text-sm text-muted-foreground'>{t("anime.notInList")}</p>
					) : (
						<div className='max-w-xl'>
							<MyListRows anime={anime} />
						</div>
					),
				},
		recommended: showRecommended
			? { label: t("community.recommended"), body: <RecommendedSection mediaId={anime.id} items={social?.recommendations} canVote={community.socialLoaded} from={from} /> }
			: null,
		following: showFollowing ? { label: t("community.following"), body: <FollowingSection mediaId={anime.id} first={social?.following} episodes={anime.episodes} /> } : null,
		episodes:
			book || !shown("episodes")
				? null
				: {
						label: t("anime.episodes"),
						aside: (
							<div>
								<p className='flex items-baseline gap-1 tabular-nums'>
									<span className='text-2xl font-bold'>{filesInLibrary}</span>
									<span className='text-xs font-semibold text-muted-foreground'>/ {anime.episodes > 0 ? anime.episodes : t("seasons.unknownMark")}</span>
								</p>
								<p className='text-xs text-muted-foreground'>{t("anime.filesInLibrary")}</p>
							</div>
						),
						body: <AnimeEpisodeRows anime={anime} readOnly={readOnly} />,
					},
		cast: showCast ? { label: t("community.cast"), body: <CastSection mediaId={anime.id} first={overview?.cast} /> } : null,
		staff: showStaff ? { label: t("community.staff"), body: <StaffSection mediaId={anime.id} first={overview?.staff} /> } : null,
		stats: showStats
			? {
					label: t("community.stats"),
					body: communityFailed ? (
						<div role='alert' className='flex flex-wrap items-center gap-3'>
							<p className='text-sm text-destructive'>{community.overviewError?.message}</p>
							<Button type='button' variant='outline' size='sm' onClick={community.retry}>
								{t("common.retry")}
							</Button>
						</div>
					) : (
						<StatsSection data={overview} />
					),
				}
			: null,
		reviews: showReviews
			? {
					label: t("community.reviews"),
					body:
						socialFailed && community.socialError ? (
							<LoadError error={community.socialError} onRetry={community.retry} />
						) : (
							<ReviewsSection mediaId={anime.id} first={social?.reviews} onOpen={setReaderTarget} />
						),
				}
			: null,
		threads: showThreads ? { label: t("community.threads"), body: <ThreadsSection mediaId={anime.id} first={social?.threads} onOpen={setReaderTarget} /> } : null,
		related: showRelated ? { label: t("anime.related"), body: <RelatedMediaSection items={anime.related} from={from} /> } : null,
		matching:
			book || !shown("matching")
				? null
				: {
						label: t("anime.matching"),
						body: (
							<div className='flex flex-col gap-4'>
								<AnimeAltTitles anime={anime} />
								{readOnly ? null : <MatchingRows anime={anime} />}
							</div>
						),
					},
	};
	const shownParts = orderTitleSections(settings?.titleSectionOrder ?? []).flatMap((id) => {
		const part = parts[id];
		return part ? [{ id, ...part }] : [];
	});
	const sections = [{ id: "overview", label: t("anime.overview") }, ...shownParts.map(({ id, label }) => ({ id, label }))];

	useEffect(() => {
		if (infoTab === "episodes" && viewport) {
			document.getElementById("title-episodes")?.scrollIntoView({ block: "start" });
		}
	}, [infoTab, viewport]);
	// after the tab scroll above: coming back from an entity page wins
	useTitleScrollReturn(viewport);

	return (
		<AnimeInfoFormContext
			value={{
				form,
				defaultValues,
				resetTo: (values) => {
					setDefaultValues(values);
					form.reset(values);
					setEditing(null);
				},
				serverError,
				setServerError,
				editing,
				setEditing,
				editBefore: edit?.before,
				cancelEditing,
			}}>
			{/* relative: the Save bar floats over the whole page */}
			<div className='relative flex min-h-0 min-w-0 flex-1'>
				<ScrollArea gutter={false} className='h-full min-w-0 flex-1' viewportRef={setViewport}>
					{/* bottom room so the docked Save bar never covers the last section; narrow: stacked layout (@container/title) */}
					<div className='@container/title flex flex-col pb-20'>
						<header className='relative isolate overflow-hidden px-6 pt-4 pb-6 @max-[44rem]/title:px-4'>
							<div aria-hidden className='absolute inset-0 -z-10'>
								<AnimeCover id={anime.id} coverUrl={anime.coverUrl || undefined} alt='' className='size-full scale-125 opacity-40 blur-3xl saturate-150' />
								<div className='absolute inset-0 bg-linear-to-b from-background/30 via-background/70 to-background' />
							</div>
							<CopyLinkButton id={anime.id} book={book != null} />
							<div className='flex gap-6 @max-[44rem]/title:gap-4'>
								<div className='flex w-44 shrink-0 flex-col gap-2 @max-[44rem]/title:w-24'>
									<AnimeInfoPoster id={anime.id} title={anime.title} coverUrl={anime.coverUrl} />
									{book ? null : <ServiceLinks anime={anime} />}
									{book == null && readOnly ? <AnimeListAction mediaId={anime.id} onAdded={onAdded} /> : null}
								</div>
								<div className='flex min-w-0 flex-1 flex-col items-start gap-4'>
									<AnimeInfoBackHistory history={history} onBackTo={(index) => onBackTo?.(index)} onClose={onClose} />
									<div className='flex flex-col gap-1'>
										{meta.length > 0 ? <p className='text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase'>{meta}</p> : null}
										<h1
											className={cn(
												"line-clamp-3 cursor-text font-bold tracking-tight text-balance text-foreground select-text",
												anime.title.length > 60 ? "text-2xl" : "text-4xl @max-[44rem]/title:text-2xl",
											)}>
											{anime.title}
										</h1>
										{subtitles.length > 0 ? <p className='cursor-text text-base text-muted-foreground select-text'>{subtitles.join(" · ")}</p> : null}
									</div>
									<AnimeRanks averageScore={anime.averageScore} ratedRank={anime.ratedRank} popularRank={anime.popularRank} />
									{book ? <BookHeroActions id={anime.id} counts={book} /> : null}
									{readOnly ? null : (
										<div className='flex flex-wrap items-center gap-2'>
											<form.Field name='status'>
												{(field) => (
													<AnimeListStatusSelect
														className='w-44'
														value={field.state.value}
														aria-label={t("anime.listStatus")}
														onValueChange={(value) => {
															setListStatus(field.handleChange, value);
														}}
													/>
												)}
											</form.Field>
											<ProgressStepper total={anime.episodes} />
											<ScoreButton />
											<PlayNextEpisodeButton animeId={anime.id} episodesWatched={anime.episodesWatched ?? 0} episodes={anime.episodes} />
										</div>
									)}
								</div>
							</div>
						</header>
						<JumpBar
							title={anime.title}
							status={readOnly ? null : defaultValues.status}
							sections={sections}
							viewport={viewport}
							settled={(!wantOverview || overview != null || communityFailed) && (!wantSocial || social != null || socialFailed)}
						/>
						<div className='flex flex-col px-6 pb-24 @max-[44rem]/title:px-4'>
							<TitleSection id='overview' label={t("anime.overview")}>
								<div className='flex flex-col gap-4'>
									<AnimeOverview anime={anime} book={book != null} community={hasCommunity ? { mediaId: anime.id, studios: overview?.studios } : undefined} />
									{book ? null : (
										<AnimeStatusNotice
											anime={{
												airingStatus: anime.airingStatus,
												lastAiredEpisode: anime.lastAiredEpisode,
												nextAiringAt: anime.nextAiringAt,
												endDate: anime.endDate,
											}}
										/>
									)}
								</div>
							</TitleSection>
							{shownParts.map(({ id, label, aside, body }) => (
								<TitleSection key={id} id={id} label={label} aside={aside}>
									{body}
								</TitleSection>
							))}
						</div>
					</div>
				</ScrollArea>
				<CommunityReader target={readerTarget} onClose={() => setReaderTarget(null)} />
				{readOnly ? null : <AnimeInfoSaveBar animeId={anime.id} serviceName={serviceLabel(service)} />}
				{readOnly ? null : <AnimeInfoLeaveGuard animeId={anime.id} serviceName={serviceLabel(service)} />}
			</div>
		</AnimeInfoFormContext>
	);
}

type TitlePart = { label: string; aside?: ReactNode; body: ReactNode };

/** the icon swap and the hint fade together */
const SWAP_MS = 200;
const iconSwap = "size-3.5 transition-[opacity,scale] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:scale-100 motion-reduce:transition-opacity";

/** Copies the title's page on the active service; the check and "Link copied" confirm it. */
function CopyLinkButton({ id, book }: { id: number; book: boolean }) {
	const { t } = useTranslation();
	const service = useActiveService();
	const [copied, setCopied] = useState(false);
	const [hintOpen, setHintOpen] = useState(false);
	// outlasts `copied` by the hint's fade, so its text doesn't change on the way out
	const [hintCopied, setHintCopied] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	useEffect(() => () => clearTimeout(timer.current), []);
	const copyLabel = t("anime.copyServiceLink", { service: serviceLabel(service) });
	const copiedLabel = t("anime.linkCopied");

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(book ? serviceMangaUrl(service, id) : serviceAnimeUrl(service, id));
			setCopied(true);
			setHintCopied(true);
			clearTimeout(timer.current);
			timer.current = setTimeout(() => {
				setCopied(false);
				setHintOpen(false);
				timer.current = setTimeout(() => setHintCopied(false), SWAP_MS);
			}, 1500);
		} catch {
			/* ignore clipboard failures */
		}
	}

	return (
		<Hint
			content={hintCopied ? copiedLabel : copyLabel}
			className='duration-200 data-ending-style:duration-200'
			side='left'
			delay={700}
			closeOnClick={false}
			// a click shows it without the hover delay and holds it as long as the check
			open={hintOpen || copied}
			onOpenChange={setHintOpen}>
			<Button
				type='button'
				variant='secondary'
				size='icon-sm'
				aria-label={copied ? copiedLabel : copyLabel}
				className='absolute top-4 right-6 z-10 @max-[44rem]/title:right-4'
				onClick={() => void copyLink()}>
				{/* both stay mounted, stacked, so they cross-fade */}
				<span aria-hidden className='grid place-items-center *:col-start-1 *:row-start-1'>
					<LinkIcon className={cn(iconSwap, copied && "scale-50 opacity-0")} />
					<CheckIcon className={cn(iconSwap, !copied && "scale-50 opacity-0")} />
				</span>
			</Button>
		</Hint>
	);
}

type BookCounts = { chapters: number; volumes: number };

/** Books can't be tracked yet: their counts and a link to the service page instead of the list controls. */
function BookHeroActions({ id, counts }: { id: number; counts: BookCounts }) {
	const { t } = useTranslation();
	const service = useActiveService();
	const facts = [
		counts.chapters > 0 ? t("anime.chapterCount", { count: counts.chapters }) : null,
		counts.volumes > 0 ? t("anime.volumeCount", { count: counts.volumes }) : null,
	].filter(Boolean);
	return (
		<div className='flex flex-col items-start gap-2'>
			{facts.length > 0 ? <p className='text-sm font-medium tabular-nums'>{facts.join(" · ")}</p> : null}
			<div className='flex flex-wrap items-center gap-3'>
				<Button type='button' variant='outline' size='sm' onClick={() => void desktopRpc.request.openExternal({ url: serviceMangaUrl(service, id) })}>
					{t("anime.openOnService", { service: serviceLabel(service) })}
					<ExternalLinkIcon data-icon='inline-end' />
				</Button>
				<span className='text-xs text-muted-foreground'>{t("anime.bookNotTracked")}</span>
			</div>
		</div>
	);
}

/** One Editorial section: a small-caps label in the left gutter, hairline above, its own error boundary. */
function TitleSection({ id, label, aside, children }: { id: string; label: string; aside?: React.ReactNode; children: React.ReactNode }) {
	return (
		<section
			id={`title-${id}`}
			data-title-section={id}
			aria-label={label}
			className='grid scroll-mt-12 grid-cols-[7.5rem_minmax(0,1fr)] gap-x-6 border-t border-border/60 py-6 first:border-t-0 @max-[44rem]/title:grid-cols-1 @max-[44rem]/title:gap-y-3'>
			<div className='flex flex-col gap-2'>
				<h2 className='text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase'>{label}</h2>
				{aside}
			</div>
			<div className='min-w-0'>
				<PanelBoundary>{children}</PanelBoundary>
			</div>
		</section>
	);
}

/** Sticky section links; the active one follows the scroll. */
function JumpBar({
	title,
	status,
	sections,
	viewport,
	settled,
}: {
	title: string;
	/** saved list status; null when the title is not on the list */
	status: ListStatus | null;
	sections: Array<{ id: string; label: string }>;
	viewport: HTMLDivElement | null;
	/** the community data (or its error) is in, so the sections have their real heights */
	settled: boolean;
}) {
	const { t } = useTranslation();
	const [active, setActive] = useState<string | undefined>(sections[0]?.id);
	const navRef = useRef<HTMLElement>(null);
	// a clicked section stays active through its scroll, even when the page ends before it reaches the top
	const pinnedRef = useRef<string | null>(null);
	// the header (and its title) has scrolled away once the bar sits at the top of the viewport
	const [stuck, setStuck] = useState(false);
	useEffect(() => {
		if (!viewport) {
			return;
		}
		const onScroll = () => {
			// the clicked section can turn out empty and leave
			if (!sections.some((section) => section.id === pinnedRef.current)) {
				pinnedRef.current = null;
			}
			const top = viewport.getBoundingClientRect().top + 56;
			let current: string | undefined = sections[0]?.id;
			for (const section of viewport.querySelectorAll<HTMLElement>("[data-title-section]")) {
				if (section.getBoundingClientRect().top <= top) {
					current = section.dataset.titleSection;
				}
			}
			// the last sections can be too short to reach the top
			if (viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 2) {
				current = sections.at(-1)?.id;
			}
			setActive(pinnedRef.current ?? current);
			const nav = navRef.current;
			setStuck(viewport.scrollTop > 0 && nav != null && nav.getBoundingClientRect().top <= viewport.getBoundingClientRect().top + 1);
		};
		// scrolling by hand (wheel, touch, keys, the scrollbar) lets the scroll position decide again
		const unpin = () => {
			pinnedRef.current = null;
		};
		const manual = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
		onScroll();
		viewport.addEventListener("scroll", onScroll, { passive: true });
		for (const type of manual) {
			viewport.addEventListener(type, unpin, { passive: true });
		}
		return () => {
			viewport.removeEventListener("scroll", onScroll);
			for (const type of manual) {
				viewport.removeEventListener(type, unpin);
			}
		};
	}, [sections, viewport]);
	// sections above a clicked one grew or left after the click: land on it again
	useEffect(() => {
		if (settled && pinnedRef.current) {
			document.getElementById(`title-${pinnedRef.current}`)?.scrollIntoView({ block: "start" });
		}
	}, [settled]);
	// keep the active entry visible in a narrow window; sideways only, so the page's own scroll is left alone
	useEffect(() => {
		const button = active ? navRef.current?.querySelector('[aria-current="true"]') : null;
		const scroller = button?.closest('[data-slot="scroll-area-viewport"]');
		if (!button || !scroller) {
			return;
		}
		const item = button.getBoundingClientRect();
		const box = scroller.getBoundingClientRect();
		// 32 px: clear of the chevron button
		scroller.scrollLeft += Math.min(0, item.left - box.left - 32) + Math.max(0, item.right - box.right + 32);
	}, [active]);
	return (
		<nav ref={navRef} aria-label={t("anime.sections")} className='sticky top-0 z-10 flex flex-col border-y border-border/60 bg-background px-6 py-[3px]'>
			{stuck ? (
				<div className='flex items-start pt-0.5 pb-1'>
					{/* the dot (6 px + 6 px gap) fills the sm buttons' 12 px start padding, so the title lines up with their labels */}
					<span
						role='img'
						aria-label={status ? t(STATUS_DOT[status].labelKey) : t("anime.notInList")}
						title={status ? t(STATUS_DOT[status].labelKey) : t("anime.notInList")}
						className={cn("mt-1.5 mr-1.5 size-1.5 shrink-0 rounded-full", status ? STATUS_DOT[status].dot : "ring-1 ring-muted-foreground ring-inset")}
					/>
					<p title={title} className='line-clamp-2 text-sm leading-tight font-semibold break-words'>
						{title}
					</p>
				</div>
			) : null}
			{/* 3 px of room each side so the scroller does not clip focus rings */}
			<ChevronScroller className='-mx-[3px]' iconClass='bg-background'>
				<div className='flex w-max gap-1 p-[3px]'>
					{sections.map((section) => (
						<Button
							key={section.id}
							type='button'
							size='sm'
							variant={active === section.id ? "secondary" : "ghost"}
							aria-current={active === section.id ? "true" : undefined}
							onClick={() => {
								pinnedRef.current = section.id;
								setActive(section.id);
								document.getElementById(`title-${section.id}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
							}}>
							{section.label}
						</Button>
					))}
				</div>
			</ChevronScroller>
		</nav>
	);
}

function AnimeRanks({ averageScore, ratedRank, popularRank }: { averageScore: number; ratedRank: number | null; popularRank: number | null }) {
	const { t } = useTranslation();
	const items = [
		averageScore > 0 ? { key: "score", value: `${averageScore}%`, label: t("anime.score"), tone: "text-foreground" } : null,
		ratedRank ? { key: "rated", value: `#${ratedRank}`, label: t("anime.highestRated"), tone: "text-amber-300" } : null,
		popularRank ? { key: "popular", value: `#${popularRank}`, label: t("anime.mostPopular"), tone: "text-red-400" } : null,
	].filter((item) => item != null);
	if (items.length === 0) {
		return null;
	}
	return (
		<dl className='flex gap-8'>
			{items.map((item) => (
				<div key={item.key} className='flex flex-col-reverse'>
					<dt className='text-xs text-muted-foreground'>{item.label}</dt>
					<dd className={cn("text-3xl font-bold tabular-nums", item.tone)}>{item.value}</dd>
				</div>
			))}
		</dl>
	);
}

/** Episode − / + bound to the form's progress; saved with the Save bar like the rail. */
function ProgressStepper({ total }: { total: number }) {
	const { t } = useTranslation();
	const { form } = useAnimeInfoForm();
	const max = total > 0 ? total : 9999;
	return (
		<form.Field name='progress'>
			{(field) => {
				const value = typeof field.state.value === "number" ? field.state.value : 0;
				return (
					<div role='group' aria-label={t("anime.episodesWatched")} className='flex h-8 items-center rounded-md border bg-background/40'>
						<Button type='button' variant='ghost' size='icon-sm' aria-label={t("anime.oneEpisodeBack")} disabled={value <= 0} onClick={() => field.handleChange(value - 1)}>
							<MinusIcon />
						</Button>
						<span className='min-w-16 px-1 text-center text-sm font-semibold tabular-nums'>
							{t("anime.progressOf", { progress: value, total: total > 0 ? total : t("seasons.unknownMark") })}
						</span>
						<Button type='button' variant='ghost' size='icon-sm' aria-label={t("anime.oneEpisodeForward")} disabled={value >= max} onClick={() => field.handleChange(value + 1)}>
							<PlusIcon />
						</Button>
					</div>
				);
			}}
		</form.Field>
	);
}

/** The form's score in the shared score popover; the pick waits for Save like every other edit. */
function ScoreButton() {
	const { form } = useAnimeInfoForm();
	const score = useStore(form.store, (state) => state.values.score);
	return <AnimeScorePopover raw={typeof score === "number" ? score : null} onCommit={(raw) => form.setFieldValue("score", raw)} className='h-8' />;
}

function ServiceLinks({ anime }: { anime: AnimeDetail }) {
	const { t } = useTranslation();
	const service = useActiveService();
	const own = SERVICE_LINK_KIND[service];
	const open = (kind: Parameters<typeof externalUrl>[0]) => {
		const url = externalUrl(kind, anime.title, anime.id, service, { malId: anime.malId, anilistId: anime.anilistId });
		if (url) {
			void desktopRpc.request.openExternal({ url });
		}
	};
	return (
		<div className='grid grid-cols-4 gap-1 @max-[44rem]/title:grid-cols-2'>
			{[own, ...POSTER_LINK_KINDS.filter((kind) => kind !== own)].map((kind) => (
				<Button key={kind} type='button' variant='outline' title={externalLabel(kind)} aria-label={externalLabel(kind)} onClick={() => open(kind)}>
					{posterLinkIcon(kind)}
				</Button>
			))}
			<DropdownMenu>
				<DropdownMenuTrigger render={<Button type='button' variant='outline' title={t("anime.moreLinks")} aria-label={t("anime.moreLinks")} />}>
					<EllipsisIcon />
				</DropdownMenuTrigger>
				<DropdownMenuContent align='end'>
					{MORE_LINK_KINDS.map((kind) => (
						<DropdownMenuItem key={kind} onClick={() => open(kind)}>
							{externalLabel(kind)}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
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

/** Saves only the edited fields; resolves false when validation or the save failed (the save bar shows why). */
function useAnimeInfoSave(animeId: number): { save: () => Promise<boolean>; pending: boolean } {
	const { t } = useTranslation();
	const { form, defaultValues, resetTo, setServerError } = useAnimeInfoForm();
	const isSubmitting = useStore(form.store, (state) => state.isSubmitting);
	const utils = trpc.useUtils();
	const saveEntry = trpc.anilist.saveEntry.useMutation();
	const setLocal = trpc.anime.setLocal.useMutation();
	const pending = isSubmitting || saveEntry.isPending || setLocal.isPending;
	const save = async () => {
		let ok = false;
		setServerError(null);
		await form.handleSubmit({
			onValid: async (data) => {
				try {
					// only edited fields: the tracker may have moved progress since the page opened
					const dirty = new Set<string>(dirtyFields(form.state.values, defaultValues));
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
					ok = true;
				} catch (error) {
					setServerError(error instanceof Error ? error.message : t("anime.couldNotSaveEntry"));
				}
			},
		});
		return ok;
	};
	return { save, pending };
}

function AnimeInfoSaveBar({ animeId, serviceName }: { animeId: number; serviceName: string }) {
	const { t } = useTranslation();
	const { form, defaultValues, serverError, setServerError, setEditing, editing, editBefore } = useAnimeInfoForm();
	// an open editor's draft shows here only once it is kept (Enter or ✓)
	const values = committedValues(
		useStore(form.store, (state) => state.values),
		editing,
		editBefore,
	);
	const { save, pending } = useAnimeInfoSave(animeId);
	const dirtyKeys = dirtyFields(values, defaultValues);
	const changeCount = dirtyKeys.length;
	const isDirty = changeCount > 0;
	const open = isDirty || Boolean(serverError) || pending;
	const fieldLabel: Record<keyof AnimeInfoFormInput, string> = {
		status: t("anime.listStatus"),
		progress: t("anime.episodesWatched"),
		score: t("anime.score"),
		notes: t("anime.notes"),
		rewatching: t("anime.rewatching"),
		timesRewatched: t("anime.timesRewatched"),
		dateStarted: t("anime.started"),
		dateCompleted: t("anime.finished"),
		folder: t("anime.folder"),
		fansub: t("anime.fansubGroup"),
		userSynonyms: t("anime.alternativeTitles"),
	};
	const shown = (value: unknown) =>
		value === null || value === undefined || value === "" ? undefined : typeof value === "boolean" ? (value ? t("list.yes") : t("list.no")) : String(value);
	const changes = dirtyKeys.map((key) => ({ label: fieldLabel[key], from: shown(defaultValues[key]), to: shown(values[key]) }));
	const saveNow = () => {
		if (isDirty && !pending) {
			void save();
		}
	};

	return (
		<SaveBar open={open} rows='two' onSaveShortcut={saveNow}>
			<SaveBarStatus tone={serverError ? "error" : pending ? "pending" : "dirty"}>
				{serverError ? t("anime.couldNotSave") : t("anime.unsavedChange", { count: changeCount })}
			</SaveBarStatus>
			<SaveBarChanges items={changes} error={serverError} />
			<SaveBarActions>
				<Button
					variant='ghost'
					size='sm'
					type='button'
					disabled={pending}
					onClick={() => {
						setServerError(null);
						form.reset();
						setEditing(null);
					}}>
					{t("common.discard")}
				</Button>
				<SaveBarSaveHint note={t("anime.savesTo", { service: serviceName })}>
					<Button type='button' size='sm' loading={pending} disabled={!isDirty} onClick={saveNow}>
						{t("common.saveChanges")}
					</Button>
				</SaveBarSaveHint>
			</SaveBarActions>
		</SaveBar>
	);
}

/** Leaving the title (close, back, another title, a sidebar link, closing the window) with unsaved edits asks Save / Discard / Cancel. */
function AnimeInfoLeaveGuard({ animeId, serviceName }: { animeId: number; serviceName: string }) {
	const { t } = useTranslation();
	const { form, defaultValues, setServerError, setEditing } = useAnimeInfoForm();
	const dirty = useStore(form.store, (state) => dirtyFields(state.values, defaultValues).length > 0);
	const { save, pending } = useAnimeInfoSave(animeId);
	const dirtyRef = useRef(dirty);
	dirtyRef.current = dirty;
	const [pendingLeave, setPendingLeave] = useState<(() => void) | null>(null);
	const blocker = useBlocker({
		shouldBlockFn: ({ current, next }) =>
			dirtyRef.current && (next.pathname !== current.pathname || String((next.search as { id?: unknown }).id) !== String((current.search as { id?: unknown }).id)),
		enableBeforeUnload: false,
		withResolver: true,
	});

	useEffect(() => {
		if (!dirty) {
			return;
		}
		const release = holdUnsaved();
		const remove = addAnimeInfoLeaveGuard((leave) => {
			if (dirtyRef.current) {
				setPendingLeave(() => leave);
			} else {
				leave();
			}
		});
		return () => {
			release();
			remove();
		};
	}, [dirty]);

	const cancel = () => {
		setPendingLeave(null);
		if (blocker.status === "blocked") {
			blocker.reset();
		}
	};
	const leave = () => {
		const go = pendingLeave;
		// let the navigation through before React re-renders with the clean form
		dirtyRef.current = false;
		setPendingLeave(null);
		if (go) {
			go();
		} else if (blocker.status === "blocked") {
			blocker.proceed();
		}
	};

	return (
		<AlertDialog
			open={blocker.status === "blocked" || pendingLeave !== null}
			onOpenChange={(next) => {
				if (!next && !pending) {
					cancel();
				}
			}}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{t("anime.leaveTitle")}</AlertDialogTitle>
					<AlertDialogDescription>{t("anime.leaveDescription", { service: serviceName })}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<Button type='button' variant='outline' disabled={pending} onClick={cancel}>
						{t("common.cancel")}
					</Button>
					<Button
						type='button'
						variant='outline'
						disabled={pending}
						onClick={() => {
							setServerError(null);
							form.reset();
							setEditing(null);
							leave();
						}}>
						{t("common.discard")}
					</Button>
					<Button
						type='button'
						loading={pending}
						onClick={() => {
							void save().then((ok) => {
								// a failed save stays on the page so the save bar can show the error
								if (ok) {
									leave();
								} else {
									cancel();
								}
							});
						}}>
						{t("common.saveChanges")}
					</Button>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

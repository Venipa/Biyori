import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { CommunityStudio } from "@/lib/schemas/community";
import { OVERVIEW_FETCH } from "@/mainview/components/app/anime-info/community/sections";
import { type AnimeSeriesInfoData, formatTitleBadges, titleLanguageLabel } from "@/mainview/components/app/anime-info/series-info";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/mainview/components/ui/popover";
import { Spinner } from "@/mainview/components/ui/spinner";
import { airingStatusLabel } from "@/mainview/lib/anime-airing-notice";
import { clearAnimeInfoFromHistory, guardAnimeInfoLeave } from "@/mainview/lib/anime-info-nav";
import { animeTypeLabel, genreLabel } from "@/mainview/lib/anime-list-filter";
import { useOpenEntity } from "@/mainview/lib/entity-nav";
import { setListFilterText } from "@/mainview/lib/list-filter";
import { parseSeasonLabel } from "@/mainview/lib/season-view";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import { ANIME_LIST_SEARCH_TAB } from "@/shared/list";

const FOLDED_CHIPS = 8;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
	return (
		<span className='min-w-0'>
			<span className='text-muted-foreground'>{label}</span> <span className='text-foreground'>{children}</span>
		</span>
	);
}

const factLinkClass =
	"rounded-xs underline decoration-muted-foreground/40 underline-offset-4 outline-none hover:decoration-foreground focus-visible:ring-2 focus-visible:ring-ring";

/** Opens the season in Seasons; a label that is no season stays plain text. */
export function SeasonLink({ label, className }: { label: string; className?: string }) {
	const navigate = useNavigate();
	const season = parseSeasonLabel(label);
	if (!season) {
		return label;
	}
	return (
		<button
			type='button'
			className={cn(factLinkClass, className)}
			onClick={() =>
				guardAnimeInfoLeave(() => {
					clearAnimeInfoFromHistory();
					void navigate({ to: "/app/seasons", search: { season: season.season, year: season.seasonYear } });
				})
			}>
			{label}
		</button>
	);
}

/** Genre or tag chip; a click asks before it leaves the sheet for a list search. */
function FacetChip({ field, value, label }: { field: "genre" | "tags"; value: string; label: string }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	return (
		<Popover>
			<PopoverTrigger render={<Badge render={<button type='button' />} variant={field === "genre" ? "secondary" : "outline"} className='hover:bg-accent' />}>
				{label}
			</PopoverTrigger>
			<PopoverContent className='flex w-64 flex-col gap-2 p-3'>
				<p className='text-sm'>{t("anime.searchLibraryFor", { tag: label })}</p>
				<Button
					type='button'
					size='sm'
					className='self-end'
					onClick={() => {
						// filter words split on spaces; the matcher ignores spaces, so "FemaleProtagonist" still meets "Female Protagonist"
						guardAnimeInfoLeave(() => {
							setListFilterText(`${field}:${value.replaceAll(" ", "")}`);
							clearAnimeInfoFromHistory();
							void navigate({ to: "/app/anime-list", search: { tab: ANIME_LIST_SEARCH_TAB } });
						});
					}}>
					<SearchIcon />
					{t("anime.searchLibrary")}
				</Button>
			</PopoverContent>
		</Popover>
	);
}

/** AniList accounts only; `studios` (with ids) arrive with the community overview. */
type StudioLinks = { mediaId: number; studios: CommunityStudio[] | undefined };

/** Studio and Producers as separate facts whose names open the studio's page. */
function StudioFacts({ mediaId, studios, names }: StudioLinks & { names: string[] }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const openEntity = useOpenEntity();
	const [pending, setPending] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	// a slow lookup must not navigate after the title is gone
	const mounted = useRef(true);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	// stored titles only have names, the first being the main studio
	const list: { id?: number; name: string; isMain: boolean }[] = studios?.length ? studios : names.map((name, index) => ({ name, isMain: index === 0 }));

	const open = async ({ name, id: knownId, isMain }: (typeof list)[number]) => {
		if (pending != null) {
			return;
		}
		setError(null);
		if (knownId != null) {
			openEntity({ kind: "studio", id: knownId, name, producer: !isMain });
			return;
		}
		setPending(name);
		try {
			const data = await utils.community.overview.fetch({ mediaId }, OVERVIEW_FETCH);
			const found = data.studios.find((studio) => studio.name.toLowerCase() === name.trim().toLowerCase());
			if (!mounted.current) {
				return;
			}
			if (found) {
				openEntity({ kind: "studio", id: found.id, name: found.name, producer: !found.isMain });
			} else {
				setError(t("community.studioNotFound"));
			}
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : t("community.couldNotLoad"));
		} finally {
			setPending(null);
		}
	};

	const fact = (label: string, items: typeof list) =>
		items.length > 0 ? (
			<Fact label={label}>
				{items.map((studio, index) => (
					<span key={studio.name}>
						{index > 0 ? ", " : null}
						<button type='button' className={factLinkClass} aria-busy={pending === studio.name} onClick={() => void open(studio)}>
							{studio.name}
						</button>
						{pending === studio.name ? <Spinner size='sm' className='ml-1 inline-block align-middle' /> : null}
					</span>
				))}
			</Fact>
		) : null;

	return (
		<>
			{fact(
				t("community.studio"),
				list.filter((studio) => studio.isMain),
			)}
			{fact(
				t("anime.producers"),
				list.filter((studio) => !studio.isMain),
			)}
			{error ? (
				<span role='alert' className='w-full text-destructive'>
					{error}
				</span>
			) : null}
		</>
	);
}

/** Synopsis, facts and genre/tag chips, set as running text for the title page's Overview section. */
/** `book`: a manga or novel, whose hero already shows chapters and volumes and whose "season" is its start year. */
export function AnimeOverview({ anime, book = false, community }: { anime: AnimeSeriesInfoData; book?: boolean; community?: StudioLinks }) {
	const { t } = useTranslation();
	const [allChips, setAllChips] = useState(false);
	const chips = [
		...(anime.genres ?? []).map((genre) => ({ field: "genre" as const, value: genre, label: genreLabel(genre) })),
		...(anime.tags ?? []).map((tag) => ({ field: "tags" as const, value: tag, label: tag })),
	];
	const shown = allChips ? chips : chips.slice(0, FOLDED_CHIPS);
	const producers = anime.producers ?? [];

	return (
		<div className='flex flex-col gap-4'>
			{anime.synopsis != null ? <SynopsisText text={anime.synopsis || "-"} /> : null}
			<p className='flex flex-wrap gap-x-5 gap-y-1 text-sm'>
				<Fact label={t("anime.type")}>{anime.type ? animeTypeLabel(anime.type) : "-"}</Fact>
				{book ? null : <Fact label={t("anime.episodes")}>{anime.episodes > 0 ? anime.episodes : t("seasons.unknownMark")}</Fact>}
				<Fact label={book ? t("anime.year") : t("anime.season")}>{anime.season ? <SeasonLink label={anime.season} /> : "-"}</Fact>
				<Fact label={t("anime.status")}>{anime.airingStatus ? airingStatusLabel(anime.airingStatus) : "-"}</Fact>
				{community ? (
					<StudioFacts mediaId={community.mediaId} studios={community.studios} names={producers} />
				) : producers.length > 0 ? (
					<Fact label={t("anime.producers")}>{producers.join(", ")}</Fact>
				) : null}
				{anime.broadcast ? <Fact label={t("anime.broadcast")}>{anime.broadcast}</Fact> : null}
			</p>
			{chips.length > 0 ? (
				<div className='flex flex-wrap gap-1' role='group' aria-label={t("anime.genresAndTags")}>
					{shown.map((chip) => (
						<FacetChip key={`${chip.field}:${chip.value}`} field={chip.field} value={chip.value} label={chip.label} />
					))}
					{chips.length > FOLDED_CHIPS ? (
						<Badge render={<button type='button' />} variant='outline' className='border-dashed text-muted-foreground hover:bg-accent' onClick={() => setAllChips((open) => !open)}>
							{allChips ? t("anime.showLess") : t("anime.moreChips", { count: chips.length - FOLDED_CHIPS })}
						</Badge>
					) : null}
				</div>
			) : null}
		</div>
	);
}

/** Service titles (English, Romaji, Native always; synonyms behind show more unless they are all there is). */
export function AnimeAltTitles({ anime }: { anime: AnimeSeriesInfoData }) {
	const altTitles = formatTitleBadges(anime);
	const [allTitles, setAllTitles] = useState(false);
	const mainTitles = altTitles.filter((item) => item.language);
	const foldTitles = mainTitles.length > 0 && mainTitles.length < altTitles.length;
	const shownTitles = foldTitles && !allTitles ? mainTitles : altTitles;
	if (altTitles.length === 0) {
		return null;
	}
	return (
		<div className='flex flex-col gap-1.5'>
			<div className='flex flex-wrap gap-1'>
				{shownTitles.map((item) => (
					<Badge key={`${item.language}:${item.title}`} variant='secondary' className='h-auto max-w-full whitespace-normal select-text'>
						{item.language ? <span className='text-[0.625rem] font-semibold tracking-wide text-muted-foreground uppercase'>{titleLanguageLabel(item.language)}</span> : null}
						<span className='select-text'>{item.title}</span>
					</Badge>
				))}
			</div>
			{foldTitles ? <ShowMoreLink expanded={allTitles} onToggle={() => setAllTitles((open) => !open)} className='self-start text-sm' /> : null}
		</div>
	);
}

const SYNOPSIS_LIMIT = 255;

/** Long synopses start cut at SYNOPSIS_LIMIT characters with a show more / show less toggle. */
function SynopsisText({ text }: { text: string }) {
	const [expanded, setExpanded] = useState(false);
	const long = text.length > SYNOPSIS_LIMIT;
	return (
		<p className='max-w-[68ch] cursor-text select-text whitespace-pre-line text-base leading-relaxed text-foreground/90'>
			{long && !expanded ? `${text.slice(0, SYNOPSIS_LIMIT).trimEnd()}…` : text}
			{long ? (
				<>
					{" "}
					<ShowMoreLink expanded={expanded} onToggle={() => setExpanded((open) => !open)} className='align-baseline' />
				</>
			) : null}
		</p>
	);
}

function ShowMoreLink({ expanded, onToggle, className }: { expanded: boolean; onToggle: () => void; className?: string }) {
	const { t } = useTranslation();
	return (
		<Button type='button' variant='link' className={cn("h-auto p-0 text-[length:inherit] text-foreground", className)} aria-expanded={expanded} onClick={onToggle}>
			{expanded ? t("anime.showLess") : t("anime.showMore")}
		</Button>
	);
}

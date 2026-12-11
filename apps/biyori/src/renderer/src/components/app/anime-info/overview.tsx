import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useState } from "react";
import { type AnimeSeriesInfoData, formatTitleBadges, titleLanguageLabel } from "@/mainview/components/app/anime-info/series-info";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/mainview/components/ui/popover";
import { airingStatusLabel } from "@/mainview/lib/anime-airing-notice";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { animeTypeLabel, genreLabel } from "@/mainview/lib/anime-list-filter";
import { setListFilterText } from "@/mainview/lib/list-filter";
import { cn } from "@/mainview/lib/utils";
import { ANIME_LIST_SEARCH_TAB } from "@/shared/list";

const FOLDED_CHIPS = 8;

function StatTile({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
	return (
		<div className={`flex min-w-0 flex-col rounded-md bg-muted/50 px-2.5 py-1.5 ${className ?? ""}`}>
			<span className='text-xs text-muted-foreground'>{label}</span>
			<span className='truncate text-sm font-medium'>{children}</span>
		</div>
	);
}

/** Genre or tag chip; a click asks before it leaves the sheet for a list search. */
function FacetChip({ field, value, label }: { field: "genre" | "tags"; value: string; label: string }) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const nav = useAnimeInfoNav();
	return (
		<Popover>
			<PopoverTrigger render={<Badge render={<button type='button' />} variant={field === "genre" ? "secondary" : "outline"} className='cursor-pointer hover:bg-accent' />}>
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
						setListFilterText(`${field}:${value.replaceAll(" ", "")}`);
						nav.close();
						void navigate({ to: "/app/anime-list", search: { tab: ANIME_LIST_SEARCH_TAB } });
					}}>
					<SearchIcon />
					{t("anime.searchLibrary")}
				</Button>
			</PopoverContent>
		</Popover>
	);
}

export function AnimeOverview({ anime }: { anime: AnimeSeriesInfoData }) {
	const { t } = useTranslation();
	const [allChips, setAllChips] = useState(false);
	const altTitles = formatTitleBadges(anime);
	const [allTitles, setAllTitles] = useState(false);
	// language titles (English, Romaji, Native) always show; synonyms fold behind show more, unless they are all there is
	const mainTitles = altTitles.filter((item) => item.language);
	const foldTitles = mainTitles.length > 0 && mainTitles.length < altTitles.length;
	const shownTitles = foldTitles && !allTitles ? mainTitles : altTitles;
	const chips = [
		...(anime.genres ?? []).map((genre) => ({ field: "genre" as const, value: genre, label: genreLabel(genre) })),
		...(anime.tags ?? []).map((tag) => ({ field: "tags" as const, value: tag, label: tag })),
	];
	const shown = allChips ? chips : chips.slice(0, FOLDED_CHIPS);
	const producers = anime.producers ?? [];

	return (
		<div className='flex flex-col gap-4'>
			<div className='grid grid-cols-3 gap-2'>
				<StatTile label={t("list.type")}>{anime.type ? animeTypeLabel(anime.type) : "-"}</StatTile>
				<StatTile label={t("anime.episodes")}>{anime.episodes > 0 ? anime.episodes : t("seasons.unknownMark")}</StatTile>
				<StatTile label={t("anime.season")}>{anime.season || "-"}</StatTile>
				<StatTile label={t("anime.status")}>{anime.airingStatus ? airingStatusLabel(anime.airingStatus) : "-"}</StatTile>
				<StatTile label={t("anime.score")}>{anime.averageScore > 0 ? `${anime.averageScore}%` : "-"}</StatTile>
				<StatTile label={t("anime.producers")}>
					<span title={producers.join(", ")}>{producers.join(", ") || "-"}</span>
				</StatTile>
				{anime.broadcast ? (
					<StatTile label={t("anime.broadcast")} className='col-span-3'>
						{anime.broadcast}
					</StatTile>
				) : null}
			</div>
			{chips.length > 0 ? (
				<section className='flex flex-col gap-1.5'>
					<h3 className='text-sm font-semibold'>{t("anime.genresAndTags")}</h3>
					<div className='flex flex-wrap gap-1'>
						{shown.map((chip) => (
							<FacetChip key={`${chip.field}:${chip.value}`} field={chip.field} value={chip.value} label={chip.label} />
						))}
						{chips.length > FOLDED_CHIPS ? (
							<Badge
								render={<button type='button' />}
								variant='outline'
								className='cursor-pointer border-dashed text-muted-foreground hover:bg-accent'
								onClick={() => setAllChips((open) => !open)}>
								{allChips ? t("anime.showLess") : t("anime.moreChips", { count: chips.length - FOLDED_CHIPS })}
							</Badge>
						) : null}
					</div>
				</section>
			) : null}
			{anime.synopsis != null ? (
				<section className='flex flex-col gap-1.5'>
					<h3 className='text-sm font-semibold'>{t("anime.synopsis")}</h3>
					<SynopsisText text={anime.synopsis || "-"} />
				</section>
			) : null}
			{altTitles.length > 0 ? (
				<section className='flex flex-col gap-1.5'>
					<h3 className='text-sm font-semibold'>{t("anime.alternativeTitles")}</h3>
					<div className='flex flex-wrap gap-1'>
						{shownTitles.map((item) => (
							<Badge key={`${item.language}:${item.title}`} variant='secondary' className='h-auto max-w-full whitespace-normal select-text'>
								{item.language ? <span className='text-[0.625rem] font-semibold tracking-wide text-muted-foreground uppercase'>{titleLanguageLabel(item.language)}</span> : null}
								<span className='select-text'>{item.title}</span>
							</Badge>
						))}
					</div>
					{foldTitles ? <ShowMoreLink expanded={allTitles} onToggle={() => setAllTitles((open) => !open)} className='self-start' /> : null}
				</section>
			) : null}
		</div>
	);
}

const SYNOPSIS_LIMIT = 255;

/** Long synopses start cut at SYNOPSIS_LIMIT characters with a show more / show less toggle. */
function SynopsisText({ text }: { text: string }) {
	const [expanded, setExpanded] = useState(false);
	const long = text.length > SYNOPSIS_LIMIT;
	return (
		<p className='cursor-text select-text whitespace-pre-line text-sm leading-relaxed text-muted-foreground'>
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
		<Button type='button' variant='link' className={cn("h-auto cursor-pointer p-0 text-sm text-foreground", className)} aria-expanded={expanded} onClick={onToggle}>
			{expanded ? t("anime.showLess") : t("anime.showMore")}
		</Button>
	);
}

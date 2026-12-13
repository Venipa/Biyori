import { t } from "@biyori/translations/react";
import type { SeasonGroupBy, SeasonItem, SeasonSortBy, SeasonViewAs } from "@/lib/schemas/seasons";
import { animeTypeLabel } from "./anime-list-filter";

export type SeasonGroup = {
	key: string;
	label: string;
	items: SeasonItem[];
};

function dateKey(value: string | null): number {
	if (!value) {
		return Number.POSITIVE_INFINITY;
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

export function sortSeasonItems(items: SeasonItem[], sortBy: SeasonSortBy): SeasonItem[] {
	const next = [...items];
	next.sort((a, b) => {
		switch (sortBy) {
			case "date":
				return dateKey(a.startDate) - dateKey(b.startDate) || (a.title ?? "").localeCompare(b.title ?? "");
			case "episodes":
				return (b.episodes || 0) - (a.episodes || 0) || (a.title ?? "").localeCompare(b.title ?? "");
			case "score":
				return b.averageScore - a.averageScore || (a.title ?? "").localeCompare(b.title ?? "");
			case "title":
				return (a.title ?? "").localeCompare(b.title ?? "");
			default:
				return b.popularity - a.popularity || (a.title ?? "").localeCompare(b.title ?? "");
		}
	});
	return next;
}

function airingGroupKey(status: string): { key: string; label: string; order: number } {
	switch (status) {
		case "Currently airing":
			return { key: "airing", label: t("anime.currentlyAiring"), order: 0 };
		case "Not yet released":
			return { key: "notyet", label: t("anime.notYetReleased"), order: 1 };
		default:
			return { key: "finished", label: t("anime.finishedAiring"), order: 2 };
	}
}

function listGroupKey(inList: boolean): { key: string; label: string; order: number } {
	return inList ? { key: "inlist", label: t("seasons.inList"), order: 0 } : { key: "notinlist", label: t("seasons.notInList"), order: 1 };
}

function typeGroupKey(format: string): { key: string; label: string; order: number } {
	const name = format || "TV";
	return { key: name, label: animeTypeLabel(name), order: 0 };
}

function releaseMonth(index: number): string | undefined {
	switch (index) {
		case 0:
			return t("seasons.monthJan");
		case 1:
			return t("seasons.monthFeb");
		case 2:
			return t("seasons.monthMar");
		case 3:
			return t("seasons.monthApr");
		case 4:
			return t("seasons.monthMay");
		case 5:
			return t("seasons.monthJun");
		case 6:
			return t("seasons.monthJul");
		case 7:
			return t("seasons.monthAug");
		case 8:
			return t("seasons.monthSep");
		case 9:
			return t("seasons.monthOct");
		case 10:
			return t("seasons.monthNov");
		case 11:
			return t("seasons.monthDec");
		default:
			return undefined;
	}
}

function releaseDateGroupKey(startDate: string | null): { key: string; label: string; order: number } {
	const match = startDate ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate) : null;
	const month = match ? releaseMonth(Number(match[2]) - 1) : undefined;
	const day = match ? Number(match[3]) : Number.NaN;
	if (!match || !month || day < 1 || day > 31) {
		return { key: "unknown", label: t("common.unknown"), order: Number.MAX_SAFE_INTEGER };
	}
	return { key: startDate ?? "unknown", label: t("seasons.dateLabel", { month, day, year: match[1] }), order: dateKey(startDate) };
}

function seasonGroupMeta(item: SeasonItem, groupBy: SeasonGroupBy, inListIds: ReadonlySet<number>): { key: string; label: string; order: number } {
	switch (groupBy) {
		case "list":
			return listGroupKey(inListIds.has(item.id));
		case "type":
			return typeGroupKey(item.format);
		case "date":
			return releaseDateGroupKey(item.startDate);
		default:
			return airingGroupKey(item.status);
	}
}

export function groupSeasonItems(options: { items: SeasonItem[]; groupBy: SeasonGroupBy; inListIds: ReadonlySet<number> }): SeasonGroup[] {
	const buckets = new Map<string, { label: string; order: number; items: SeasonItem[] }>();

	for (const item of options.items) {
		const meta = seasonGroupMeta(item, options.groupBy, options.inListIds);
		const bucket = buckets.get(meta.key) ?? {
			label: meta.label,
			order: meta.order,
			items: [],
		};
		bucket.items.push(item);
		buckets.set(meta.key, bucket);
	}

	return [...buckets.entries()]
		.sort((a, b) => a[1].order - b[1].order || a[1].label.localeCompare(b[1].label))
		.map(([key, value]) => ({
			key,
			label: value.label,
			items: value.items,
		}));
}

export function shiftSeason(season: "WINTER" | "SPRING" | "SUMMER" | "FALL", year: number, delta: -1 | 1): { season: "WINTER" | "SPRING" | "SUMMER" | "FALL"; seasonYear: number } {
	const order = ["WINTER", "SPRING", "SUMMER", "FALL"] as const;
	const index = order.indexOf(season);
	const nextIndex = index + delta;
	if (nextIndex < 0) {
		return { season: "FALL", seasonYear: year - 1 };
	}
	if (nextIndex > 3) {
		return { season: "WINTER", seasonYear: year + 1 };
	}
	return { season: order[nextIndex], seasonYear: year };
}

/** The picked season with `radius` neighbours on each side, oldest first. */
export function seasonStrip(
	season: "WINTER" | "SPRING" | "SUMMER" | "FALL",
	year: number,
	radius = 2,
): Array<{ season: "WINTER" | "SPRING" | "SUMMER" | "FALL"; seasonYear: number }> {
	const before: Array<{ season: "WINTER" | "SPRING" | "SUMMER" | "FALL"; seasonYear: number }> = [];
	const after: typeof before = [];
	let back = { season, seasonYear: year };
	let ahead = { season, seasonYear: year };
	for (let step = 0; step < radius; step += 1) {
		back = shiftSeason(back.season, back.seasonYear, -1);
		ahead = shiftSeason(ahead.season, ahead.seasonYear, 1);
		before.unshift(back);
		after.push(ahead);
	}
	return [...before, { season, seasonYear: year }, ...after];
}

function seasonName(season: string): string {
	switch (season.toUpperCase()) {
		case "WINTER":
			return t("seasons.winter");
		case "SPRING":
			return t("seasons.spring");
		case "SUMMER":
			return t("seasons.summer");
		case "FALL":
			return t("seasons.fall");
		default:
			return season ? `${season.charAt(0)}${season.slice(1).toLowerCase()}` : "";
	}
}

/** "Fall 2026" (the stored anime season) to the season view's input; null for anything else. */
export function parseSeasonLabel(label: string): { season: "WINTER" | "SPRING" | "SUMMER" | "FALL"; seasonYear: number } | null {
	const match = /^(winter|spring|summer|fall)\s+(\d{4})$/i.exec(label.trim());
	return match?.[1] && match[2] ? { season: match[1].toUpperCase() as "WINTER" | "SPRING" | "SUMMER" | "FALL", seasonYear: Number(match[2]) } : null;
}

export function formatSeasonLabel(season: string, year: number | null | undefined): string {
	if (!season && !year) {
		return "";
	}
	const label = season ? seasonName(season) : "";
	if (label && year) {
		return `${label} ${year}`;
	}
	return label || String(year ?? "");
}

export function formatPopularity(popularity: number): string {
	if (popularity <= 0) {
		return t("seasons.unknownMark");
	}
	return t("seasons.users", { amount: popularity.toLocaleString() });
}

export function formatCommunityScore(score: number): string {
	return score > 0 ? `${score}%` : t("seasons.unknownMark");
}

export function imageFooterText(item: SeasonItem, sortBy: SeasonSortBy): string {
	switch (sortBy) {
		case "date":
			return item.startDate ?? t("seasons.unknownMark");
		case "episodes":
			return item.episodes > 0 ? t("seasons.episodeCount", { count: item.episodes }) : t("common.unknown");
		case "score":
			return formatCommunityScore(item.averageScore);
		case "title":
			return item.title;
		default:
			return formatPopularity(item.popularity);
	}
}

/** Airing state as a thin accent line (no text on it). */
export function airingLineClass(status: string): string {
	return airingBarClass(status).split(" ")[0] ?? "";
}

export function airingBarClass(status: string): string {
	switch (status) {
		case "Currently airing":
			return "bg-emerald-600 text-white";
		case "Not yet released":
			return "bg-rose-600 text-white";
		default:
			return "bg-sky-600 text-white";
	}
}

function stampMonth(index: number): string | undefined {
	switch (index) {
		case 0:
			return t("seasons.stampJan");
		case 1:
			return t("seasons.stampFeb");
		case 2:
			return t("seasons.stampMar");
		case 3:
			return t("seasons.stampApr");
		case 4:
			return t("seasons.stampMay");
		case 5:
			return t("seasons.stampJun");
		case 6:
			return t("seasons.stampJul");
		case 7:
			return t("seasons.stampAug");
		case 8:
			return t("seasons.stampSep");
		case 9:
			return t("seasons.stampOct");
		case 10:
			return t("seasons.stampNov");
		case 11:
			return t("seasons.stampDec");
		default:
			return undefined;
	}
}

/** Printed-guide date stub. `startDate` is `YYYY-MM-DD` from Anilist. */
export function airStamp(startDate: string | null): { month: string; day: string } | null {
	if (!startDate) {
		return null;
	}
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
	if (!match) {
		return null;
	}
	const month = stampMonth(Number(match[2]) - 1);
	const day = Number(match[3]);
	if (!month || !Number.isFinite(day) || day < 1 || day > 31) {
		return null;
	}
	return { month, day: String(day) };
}

export function formatPopularityCompact(popularity: number): string {
	if (popularity <= 0) {
		return "?";
	}
	if (popularity >= 1_000_000) {
		return `${(popularity / 1_000_000).toFixed(1)}m`;
	}
	if (popularity >= 10_000) {
		return `${Math.round(popularity / 1000)}k`;
	}
	if (popularity >= 1000) {
		return `${(popularity / 1000).toFixed(1)}k`;
	}
	return String(popularity);
}

/** Status chips over the season grid. */
export const SEASON_FACETS = ["all", "airing", "upcoming", "onList", "notOnList"] as const;
export type SeasonFacet = (typeof SEASON_FACETS)[number];

export function matchesSeasonFacet(item: { id: number; status: string }, facet: SeasonFacet, inListIds: ReadonlySet<number>): boolean {
	switch (facet) {
		case "airing":
			return item.status === "Currently airing";
		case "upcoming":
			return item.status === "Not yet released";
		case "onList":
			return inListIds.has(item.id);
		case "notOnList":
			return !inListIds.has(item.id);
		default:
			return true;
	}
}

/** Fixed card widths (px) so cards keep their size on resize; guide is a single column. */
export const SEASON_CARD_WIDTH = { images: 160, tiles: 416 } as const;
export const SEASON_GRID_GAP = 12;
export const SEASON_HEADER_HEIGHT = 40;
/** Extra room under a group's last row, so it doesn't touch the next header. */
export const SEASON_GROUP_END = 16;

export function seasonGridPadding(viewAs: SeasonViewAs): number {
	return viewAs === "images" ? 16 : 12;
}

/** Card width once a row's leftover space is shared out: the column count comes from the minimum width, then cards stretch. */
export function seasonCardWidth(viewAs: SeasonViewAs, width: number, columns: number): number {
	if (viewAs === "guide") {
		return width;
	}
	return Math.max(SEASON_CARD_WIDTH[viewAs], Math.floor((width - seasonGridPadding(viewAs) * 2 - SEASON_GRID_GAP * (columns - 1)) / columns));
}

/** A wider tile grows its poster a little (96 px at 416, at most 120); the rest of the width goes to the text. */
export function seasonTilePosterWidth(cardWidth: number): number {
	return Math.min(120, Math.max(96, Math.round(96 + (cardWidth - SEASON_CARD_WIDTH.tiles) / 8)));
}

/** Tile height: 2:3 poster + 24 px padding + 2 px border (170 at the minimum width). */
export function seasonTileHeight(cardWidth: number): number {
	return Math.round(seasonTilePosterWidth(cardWidth) * 1.5) + 26;
}

/** Fixed virtual row heights (rows are clipped to these): row top padding (pt-3) + card; guide = 64px row + 1px border. */
export function seasonRowHeight(viewAs: SeasonViewAs, cardWidth: number): number {
	if (viewAs === "guide") {
		return 65;
	}
	return 12 + (viewAs === "images" ? Math.ceil(cardWidth * 1.5) : seasonTileHeight(cardWidth));
}

export function seasonGridColumns(viewAs: SeasonViewAs, width: number): number {
	if (viewAs === "guide") {
		return 1;
	}
	const card = SEASON_CARD_WIDTH[viewAs];
	return Math.max(1, Math.floor((width - seasonGridPadding(viewAs) * 2 + SEASON_GRID_GAP) / (card + SEASON_GRID_GAP)));
}

export type SeasonVirtualItem<T> = { type: "header"; key: string; label: string; count: number } | { type: "row"; key: string; items: T[]; last: boolean };

export function flattenSeasonVirtualItems<T>(groups: Array<{ key: string; label: string; items: T[] }>, columns: number): SeasonVirtualItem<T>[] {
	const cols = Math.max(1, columns);
	const out: SeasonVirtualItem<T>[] = [];
	for (const group of groups) {
		out.push({ type: "header", key: `h-${group.key}`, label: group.label, count: group.items.length });
		for (let index = 0; index < group.items.length; index += cols) {
			out.push({ type: "row", key: `r-${group.key}-${index}`, items: group.items.slice(index, index + cols), last: index + cols >= group.items.length });
		}
	}
	return out;
}

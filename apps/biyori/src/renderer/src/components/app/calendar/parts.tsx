import { t, useTranslation } from "@biyori/translations/react";
import { CirclePlayIcon, FlagIcon } from "lucide-react";
import type { ReactElement } from "react";
import { IdleItemContextMenu } from "@/mainview/components/app/now-playing/item-menu";
import { continueFromShow } from "@/mainview/components/app/now-playing/utils";
import { type CalendarEpisode, type EpisodeState, episodeRange } from "@/mainview/lib/airing-calendar";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { cn } from "@/mainview/lib/utils";

export const STATE_COLOR: Record<EpisodeState, string> = {
	library: "oklch(0.72 0.12 150)",
	missing: "oklch(0.77 0.12 75)",
	upcoming: "oklch(0.66 0.13 250)",
	watched: "oklch(0.55 0 0)",
};

export const episodeKey = (item: CalendarEpisode): string => `${item.show.id}-${item.episode}`;

/**
 * Premiere or finale, next to the episode number; dimmed like the rest of a watched episode.
 * `hint` off: where a hover card already names it.
 * The mouse ignores the icon itself: moving across its separate lines would keep restarting the wait for the title.
 */
export function EpisodeMark({ mark, dimmed, hint = true, className }: { mark: CalendarEpisode["mark"]; dimmed: boolean; hint?: boolean; className?: string }) {
	const { t } = useTranslation();
	if (!mark) {
		return null;
	}
	const Icon = mark === "premiere" ? CirclePlayIcon : FlagIcon;
	const label = mark === "premiere" ? t("calendar.premiere") : t("calendar.finale");
	return (
		<span role='img' aria-label={label} title={hint ? label : undefined} className={cn("inline-flex shrink-0", className)}>
			<Icon aria-hidden className={cn("pointer-events-none size-3.5", dimmed ? "text-muted-foreground" : "text-foreground")} />
		</span>
	);
}

/** "Episode 5", "Episodes 1–7" or "Movie"; `total` adds "of 12" when the count is known. */
export function episodeText(item: CalendarEpisode, total = false): string {
	const { show, episode, last } = item;
	if (show.type === "Movie") {
		return t("nowPlaying.movie");
	}
	if (last > episode) {
		return t("calendar.episodes", { range: episodeRange(item) });
	}
	return total && show.episodes > 0 ? t("nowPlaying.episodeOf", { episode, total: show.episodes }) : t("nowPlaying.episodeNumber", { episode });
}

export function EpisodeMenu({ item, render }: { item: CalendarEpisode; render: ReactElement }) {
	const { show } = item;
	return <IdleItemContextMenu item={continueFromShow(show)} playNextEnabled={show.libraryEpisodes?.includes(show.episodesWatched + 1) ?? false} render={render} />;
}

export function useOpenShow(): (item: CalendarEpisode) => void {
	const animeInfo = useAnimeInfoNav();
	return ({ show }) => animeInfo.open({ id: show.id, infoTab: "main", title: show.title, coverUrl: show.coverUrl ?? undefined });
}

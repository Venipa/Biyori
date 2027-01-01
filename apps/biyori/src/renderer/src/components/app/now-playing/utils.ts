import { t } from "@biyori/translations/react";
import type { inferRouterOutputs } from "@trpc/server";
import type { CalendarShow } from "@/mainview/lib/airing-calendar";
import { formatClock } from "@/mainview/lib/format-date";
import type { ContinueWatchingItem } from "@/mainview/lib/now-playing-idle";
import type { SelectedAnime } from "@/mainview/lib/selected-anime";
import type { AppRouter } from "@/shared/app-router";
import { listStatusSchema } from "@/shared/list";

export type NowPlayingSnapshot = NonNullable<inferRouterOutputs<AppRouter>["media"]["nowPlaying"]>;

export function lastPlayedArt(
	row: { animeId: number | null; bannerUrl: string | null; coverUrl: string | null } | null,
): { id: number; url: string; kind: "banner" | "cover" } | null {
	if (row?.animeId == null) {
		return null;
	}
	if (row.bannerUrl) {
		return { id: row.animeId, url: row.bannerUrl, kind: "banner" };
	}
	if (row.coverUrl) {
		return { id: row.animeId, url: row.coverUrl, kind: "cover" };
	}
	return null;
}

export function selectedFromContinue(item: ContinueWatchingItem): SelectedAnime {
	return {
		id: item.animeId,
		title: item.title,
		folder: "",
		episodes: item.episodes ?? 0,
		episodesWatched: Math.max(0, item.nextEpisode - 1),
		status: item.status ?? "Currently watching",
		notes: "",
	};
}

export function airingCaption(episode: number, airsAt: Date): string {
	return t("nowPlaying.episodeAt", { episode, time: formatClock(airsAt.toISOString()) });
}

/** A listed show as the item its menu and cards take: "next" is the next episode to watch. */
export function continueFromShow(show: CalendarShow): ContinueWatchingItem {
	return {
		animeId: show.id,
		title: show.title,
		nextEpisode: show.episodesWatched + 1,
		coverUrl: show.coverUrl ?? undefined,
		type: show.type ?? undefined,
		episodes: show.episodes,
		status: listStatusSchema.safeParse(show.status).data,
	};
}

export function episodeLine(item: ContinueWatchingItem): string {
	const total = item.episodes != null && item.episodes > 0 ? item.episodes : null;
	return total != null ? t("nowPlaying.episodeOf", { episode: item.nextEpisode, total }) : t("nowPlaying.episodeNumber", { episode: item.nextEpisode });
}

export function formatNowPlayingLine(episode: number | null | undefined, group: string | null | undefined, isMovie: boolean = false): string {
	if (isMovie) {
		return t("nowPlaying.movie");
	}
	const episodeLineText = episode != null ? t("nowPlaying.episodeNumber", { episode }) : t("nowPlaying.episodeUnknown");
	if (group) {
		return t("nowPlaying.episodeBy", { episodeLine: episodeLineText, group });
	}
	return episodeLineText;
}

const AIRED_ALL = new Set(["Finished airing", "Finished"]);

export type EpisodeState = "watched" | "library" | "aired" | "upcoming";

/** Aired count from what is stored; unknown totals end one past the furthest known episode. */
export function episodeGrid(input: { episodes: number; airingStatus: string | null; lastAiredEpisode: number | null; progress: number; localMax: number }) {
	const aired = AIRED_ALL.has(input.airingStatus?.trim() ?? "") && input.episodes > 0 ? input.episodes : (input.lastAiredEpisode ?? 0);
	const total = input.episodes > 0 ? input.episodes : Math.max(aired + 1, input.progress + 1, input.localMax);
	return { aired, total };
}

export function episodeState(episode: number, progress: number, local: ReadonlySet<number>, aired: number): EpisodeState {
	if (episode <= progress) {
		return "watched";
	}
	if (local.has(episode)) {
		return "library";
	}
	return episode <= aired ? "aired" : "upcoming";
}

/** `size` episodes around `center`, kept inside 1..total (total 0 = unknown, the window just ends past center). */
export function episodeWindow(center: number, total: number, size = 5): number[] {
	const last = total > 0 ? total : center + Math.floor(size / 2);
	const start = Math.max(1, Math.min(center - Math.floor(size / 2), last - size + 1));
	const end = Math.min(last, start + size - 1);
	return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index);
}

/** Episodes per collapsible block in the episode table. */
export const EPISODE_BLOCK = 50;

export type EpisodeFilter = "all" | "unwatched" | "library" | "missing";

/** 0-based block of an episode (1-50 is block 0). */
export function episodeBlock(episode: number): number {
	return Math.floor((episode - 1) / EPISODE_BLOCK);
}

/** The block that opens by itself: the one holding the next episode; not started opens the first, finished the last. */
export function currentBlock(progress: number, total: number): number {
	return episodeBlock(Math.min(Math.max(progress + 1, 1), Math.max(total, 1)));
}

/** Where an opened episode pane starts: the next episode centred, the end when every row is before it, else the top. */
export function paneAnchorIndex(episodes: readonly number[], next: number): { index: number; align: "center" | "end" } | null {
	const at = episodes.indexOf(next);
	if (at >= 0) {
		return { index: at, align: "center" };
	}
	const last = episodes.length - 1;
	return last >= 0 && (episodes[last] ?? 0) < next ? { index: last, align: "end" } : null;
}

/** Chip filters: unwatched = aired and not watched, missing = aired, not watched and no file. */
export function matchesEpisodeFilter(state: EpisodeState, hasFile: boolean, filter: EpisodeFilter): boolean {
	switch (filter) {
		case "all":
			return true;
		case "unwatched":
			return state === "library" || state === "aired";
		case "library":
			return hasFile;
		case "missing":
			return state === "aired";
	}
}

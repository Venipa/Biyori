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

import { t } from "@biyori/translations/react";

export function estimateEpisodeCount(knownTotal: number, lastKnown: number): number {
	if (knownTotal > 0) {
		return knownTotal;
	}
	if (lastKnown < 12) {
		return 12;
	}
	if (lastKnown < 24) {
		return 26;
	}
	if (lastKnown < 50) {
		return 52;
	}
	return 0;
}

export function lastEpisodeNumber(input: { total: number; watched: number; available: number; aired: number; finished: boolean }): number {
	if (input.finished) {
		return input.total;
	}
	let last = input.watched;
	if (input.available !== input.total) {
		last = Math.max(last, input.available);
	}
	return Math.max(last, input.aired);
}

export type ListProgressLayout = {
	watched: number;
	aired: number;
	availableStart: number;
	availableEnd: number;
};

export function listProgressLayout(input: { watched: number; total: number; available: number; aired: number; finished: boolean }): ListProgressLayout {
	const last = lastEpisodeNumber(input);
	const estimated = estimateEpisodeCount(input.total, last);
	let aired = 0;
	let watched = 0;
	if (estimated > 0) {
		if (last > 0) {
			aired = last / estimated;
		}
		if (input.watched > 0) {
			watched = input.watched / estimated;
		}
	} else {
		if (last > 0) {
			aired = last > input.watched ? 0.85 : 0.8;
		}
		if (input.watched > 0 && last > 0) {
			watched = Math.min(0.8, (0.8 * input.watched) / last);
		}
	}
	aired = Math.min(aired, 1);
	watched = Math.min(watched, 1);

	let availableStart = 0;
	let availableEnd = 0;
	if (estimated > 0 && input.available > 0) {
		availableEnd = Math.min(input.available / estimated, 1);
	} else if (estimated === 0 && aired === 0.85 && input.available > input.watched) {
		availableStart = watched;
		availableEnd = 0.825;
	}

	return { watched, aired, availableStart, availableEnd };
}

export type EpisodeDot = "watched" | "library" | "aired" | "future";

/** Shows up to this many episodes get one square per episode; longer ones use the bar. */
export const EPISODE_DOTS_MAX = 32;

/** One state per episode for a short show, or null when the show is long or its length is unknown. */
export function episodeDots(input: { watched: number; total: number; aired: number; finished: boolean; libraryEpisodes?: number[] }): EpisodeDot[] | null {
	if (input.total <= 0 || input.total > EPISODE_DOTS_MAX) {
		return null;
	}
	const library = new Set(input.libraryEpisodes ?? []);
	const aired = input.finished ? input.total : input.aired;
	return Array.from({ length: input.total }, (_, index) => {
		const episode = index + 1;
		if (episode <= input.watched) {
			return "watched";
		}
		if (library.has(episode)) {
			return "library";
		}
		return episode <= aired ? "aired" : "future";
	});
}

/** Library episodes right after progress, so playable one after another ("+2"). */
export function readyEpisodeCount(watched: number, libraryEpisodes: number[] | undefined): number {
	const library = new Set(libraryEpisodes ?? []);
	let count = 0;
	while (library.has(watched + count + 1)) {
		count += 1;
	}
	return count;
}

export function listProgressRatio(watched: number, total: number): number {
	return listProgressLayout({
		watched,
		total,
		available: 0,
		aired: 0,
		finished: false,
	}).watched;
}

export function collapseEpisodeRanges(episodes: number[]): Array<[number, number]> {
	const sorted = [...episodes].sort((left, right) => left - right);
	const ranges: Array<[number, number]> = [];
	for (const episode of sorted) {
		const current = ranges.at(-1);
		if (!current) {
			ranges.push([episode, episode]);
			continue;
		}
		if (current[1] === episode - 1) {
			current[1] = episode;
			continue;
		}
		ranges.push([episode, episode]);
	}
	return ranges;
}

export function libraryEpisodeTooltip(input: { watched: number; total: number; aired: number; finished: boolean; libraryEpisodes?: number[]; nextAiring?: string }): string {
	const libraryEpisodes = input.libraryEpisodes ?? [];
	const have = new Set(libraryEpisodes);
	const maxLibrary = libraryEpisodes.length > 0 ? Math.max(...libraryEpisodes) : 0;
	const lastAired = lastEpisodeNumber({
		watched: input.watched,
		total: input.total,
		available: maxLibrary,
		aired: input.aired,
		finished: input.finished,
	});
	const scanUntil = Math.max(lastAired, maxLibrary, 0);
	const missing: number[] = [];
	for (let episode = 1; episode <= scanUntil; episode += 1) {
		if (!have.has(episode)) {
			missing.push(episode);
		}
	}
	const lines: string[] = [];
	if (scanUntil <= 0 || missing.length === scanUntil) {
		lines.push(t("list.episodesMissing"));
	} else if (missing.length === 0) {
		lines.push(t("list.episodesInLibrary"));
	} else {
		const missingText = collapseEpisodeRanges(missing)
			.map(([from, to]) => (to > from ? `#${from}-${to}` : `#${from}`))
			.join(", ");
		lines.push(t("list.missingEpisodes", { episodes: missingText }));
	}
	if (!input.finished && lastAired > input.watched) {
		lines.push(t("list.airedEstimated", { episode: lastAired }));
	}
	if (input.nextAiring) {
		lines.push(t("list.nextAiring", { when: input.nextAiring }));
	}
	return lines.join("\n");
}

export function nextEpisodeIsAvailable(input: {
	nextEpisode: number;
	totalEpisodes?: number | null;
	lastAiredEpisode?: number | null;
	libraryEpisodes?: readonly number[] | null;
}): boolean {
	const next = input.nextEpisode;
	if (!Number.isFinite(next) || next < 1) {
		return false;
	}
	const total = input.totalEpisodes ?? 0;
	if (total > 0 && next > total) {
		return false;
	}
	if (input.libraryEpisodes?.includes(next)) {
		return true;
	}
	return (input.lastAiredEpisode ?? 0) >= next;
}

export function listProgressLabel(watched: number, total: number): { watched: string; total: string } {
	const capped = total > 0 ? Math.min(Math.max(watched, 0), total) : Math.max(watched, 0);
	return {
		watched: String(capped),
		total: total > 0 ? String(total) : "?",
	};
}

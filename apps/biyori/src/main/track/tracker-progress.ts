import type { AppSettings } from "../../lib/schemas/app-settings";
import type { HistoryChanges } from "../../lib/schemas/history-changes";
import type { QueuePayload } from "./queue";
import type { MatchedAnime } from "./types";

/** Today's date (YYYY-MM-DD) on the user's clock; toISOString() would give the UTC day. */
export function localIsoDate(now = new Date()): string {
	return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

type ProgressMatch = Pick<MatchedAnime, "episodes" | "episodesWatched" | "status" | "rewatching" | "timesRewatched" | "dateStarted" | "dateCompleted">;

export function marksEpisodeAdvanced(current: { episodesWatched: number; rewatching: boolean } | undefined, payload: { progress?: number; rewatching?: boolean }): boolean {
	if (!current || payload.progress == null) {
		return false;
	}
	if (current.rewatching || payload.rewatching === true) {
		return false;
	}
	return payload.progress > current.episodesWatched;
}

/** Progress the next episode counts from; a rewatch of a finished series starts over at 0. */
function baseProgress(match: ProgressMatch): number {
	return match.rewatching && match.episodes > 0 && match.episodesWatched >= match.episodes ? 0 : match.episodesWatched;
}

/** Taiga's update_decision: a file starting past the next episode always asks, whatever askToConfirmUpdate says. */
export function isSkipAhead(match: ProgressMatch, lowestEpisode: number): boolean {
	return lowestEpisode > baseProgress(match) + 1;
}

export function canApplyProgress(match: ProgressMatch, episode: number, settings: Pick<AppSettings, "ignoreOutOfRangeEpisode">): boolean {
	const progress = baseProgress(match);
	if (episode <= progress) {
		return false;
	}
	if (match.episodes > 0 && episode > match.episodes) {
		return false;
	}
	if (settings.ignoreOutOfRangeEpisode && episode > progress + 1) {
		return false;
	}
	if (match.status === "Completed" && !match.rewatching) {
		return false;
	}
	return true;
}

export function progressPayload(match: ProgressMatch, episode: number): QueuePayload {
	const finished = match.episodes > 0 && episode >= match.episodes;
	const completedRewatch = finished && match.rewatching;
	return {
		progress: episode,
		status: finished ? "Completed" : "Currently watching",
		rewatching: completedRewatch ? false : undefined,
		timesRewatched: completedRewatch ? match.timesRewatched + 1 : undefined,
		dateStarted: episode >= 1 && !match.dateStarted ? localIsoDate() : undefined,
		// Taiga keeps the first completion date; a finished rewatch must not overwrite it
		dateCompleted: finished && !match.dateCompleted ? localIsoDate() : undefined,
	};
}

/** An extra (creditless OP/ED, PV) is never matched, and would otherwise notify on every play. */
export function unrecognizedNotice(match: unknown, parsed: { extra: boolean }, settings: Pick<AppSettings, "notifyOnUnrecognized">): boolean {
	return !match && !parsed.extra && settings.notifyOnUnrecognized;
}

export function withAppliedProgress<T extends ProgressMatch>(match: T, episode: number): T {
	const payload = progressPayload(match, episode);
	return {
		...match,
		episodesWatched: payload.progress ?? episode,
		status: payload.status ?? match.status,
		rewatching: payload.rewatching ?? match.rewatching,
		timesRewatched: payload.timesRewatched ?? match.timesRewatched,
		dateStarted: payload.dateStarted !== undefined ? payload.dateStarted : match.dateStarted,
		dateCompleted: payload.dateCompleted !== undefined ? payload.dateCompleted : match.dateCompleted,
	};
}

type ListState = {
	status: string;
	episodesWatched: number;
	score: number | null;
	notes: string;
	rewatching: boolean;
	timesRewatched: number;
	dateStarted: string | null;
	dateCompleted: string | null;
};

/** Diff a queued payload against the current list entry; a missing entry counts every provided field as changed. */
export function historyChanges(current: ListState | undefined, payload: QueuePayload): HistoryChanges {
	const changes: HistoryChanges = {};
	if (payload.progress != null && payload.progress !== current?.episodesWatched) {
		changes.episode = payload.progress;
	}
	if (payload.status !== undefined && payload.status !== current?.status) {
		changes.status = payload.status;
	}
	if (payload.score !== undefined && payload.score !== current?.score) {
		changes.score = payload.score;
	}
	if (payload.notes !== undefined && payload.notes !== (current?.notes ?? "")) {
		changes.notes = true;
	}
	if (
		(payload.rewatching !== undefined && payload.rewatching !== current?.rewatching) ||
		(payload.timesRewatched !== undefined && payload.timesRewatched !== current?.timesRewatched)
	) {
		changes.rewatch = true;
	}
	if (
		(payload.dateStarted !== undefined && payload.dateStarted !== current?.dateStarted) ||
		(payload.dateCompleted !== undefined && payload.dateCompleted !== current?.dateCompleted)
	) {
		changes.dates = true;
	}
	return changes;
}

/**
 * Whether the list update is due, and seconds left (for the countdown). The percent rule needs a known percent from a
 * connected player; without one the delay applies, and the delay keeps counting either way so a dropped connection falls back without restarting.
 */
export function updateDue(input: {
	rule: "time" | "percent";
	percent: number;
	delaySeconds: number;
	elapsedSeconds: number;
	played: { percent: number; duration: number } | null;
}): { due: boolean; remainingSeconds: number } {
	if (input.rule === "percent" && input.played) {
		const remaining = Math.ceil(((input.percent - input.played.percent) / 100) * input.played.duration);
		return remaining <= 0 || input.played.percent >= input.percent ? { due: true, remainingSeconds: 0 } : { due: false, remainingSeconds: Math.max(1, remaining) };
	}
	const remaining = Math.max(0, Math.ceil(input.delaySeconds - input.elapsedSeconds));
	return { due: remaining === 0, remainingSeconds: remaining };
}

/** The clock hands over to a full tick only when the countdown reaches 0, not on every later step that stays at 0. */
export function becameDue(previousRemaining: number, nextRemaining: number): boolean {
	return previousRemaining > 0 && nextRemaining === 0;
}

/** Whether the playing episode's update is held until the player closes; false once it was written or skipped, even if the hold was not cleared. */
export function isWaitingForExit(held: { animeId: number; episode: number } | null, playing: { animeId: number | undefined; episode: number | null; applied: boolean }): boolean {
	return held != null && !playing.applied && held.animeId === playing.animeId && held.episode === playing.episode;
}

/** A held or asked-for update, or null when the user has matched the playing file to another anime or episode since. */
export function updateStillFor<T extends { animeId: number; episode: number }>(update: T | null, playing: { animeId: number | undefined; episode: number | null }): T | null {
	return update?.animeId === playing.animeId && update?.episode === playing.episode ? update : null;
}

/** Seconds to add to the watch delay since the last tick; capped so sleep or a stalled timer is not counted as watching. */
export function watchGapSeconds(now: number, lastTickAt: number, pollSeconds: number): number {
	return Math.min(Math.max(0, (now - lastTickAt) / 1000), Math.max(1, pollSeconds) * 3);
}

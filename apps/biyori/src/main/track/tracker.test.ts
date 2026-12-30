import { describe, expect, test } from "bun:test";
import {
	becameDue,
	canApplyProgress,
	isSkipAhead,
	isWaitingForExit,
	localIsoDate,
	marksEpisodeAdvanced,
	progressPayload,
	unrecognizedNotice,
	updateDue,
	updateStillFor,
	watchGapSeconds,
	withAppliedProgress,
} from "./tracker-progress";

test("localIsoDate uses the local day, not the UTC day", () => {
	expect(localIsoDate(new Date(2026, 11, 10, 0, 30))).toBe("2026-12-10");
	expect(localIsoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
});

const completedRewatch = {
	episodes: 12,
	episodesWatched: 12,
	status: "Completed",
	rewatching: true,
	timesRewatched: 2,
	dateStarted: "2026-01-01",
	dateCompleted: "2026-01-15",
};

test("an update waiting to be written is dropped once the playing file is matched to another anime or episode", () => {
	const held = { animeId: 1, episode: 5 };
	expect(updateStillFor(held, { animeId: 1, episode: 5 })).toBe(held);
	expect(updateStillFor(held, { animeId: 2, episode: 5 })).toBeNull();
	expect(updateStillFor(held, { animeId: 1, episode: 6 })).toBeNull();
	expect(updateStillFor(held, { animeId: undefined, episode: 5 })).toBeNull();
	expect(updateStillFor(null, { animeId: 1, episode: 5 })).toBeNull();
});

describe("marksEpisodeAdvanced", () => {
	test("counts a higher episode that is not a rewatch", () => {
		expect(marksEpisodeAdvanced({ episodesWatched: 3, rewatching: false }, { progress: 4 })).toBe(true);
	});

	test("ignores a save that keeps the same episode", () => {
		expect(marksEpisodeAdvanced({ episodesWatched: 3, rewatching: false }, { progress: 3 })).toBe(false);
	});

	test("ignores a rewatch", () => {
		expect(marksEpisodeAdvanced({ episodesWatched: 1, rewatching: true }, { progress: 2 })).toBe(false);
		expect(marksEpisodeAdvanced({ episodesWatched: 3, rewatching: false }, { progress: 4, rewatching: true })).toBe(false);
	});
});

describe("tracker progress", () => {
	test("uses zero as the baseline when a completed series is rewatched", () => {
		expect(
			canApplyProgress(completedRewatch, 1, {
				ignoreOutOfRangeEpisode: true,
			}),
		).toBe(true);
	});

	test("rejects an episode past the listed count", () => {
		expect(
			canApplyProgress({ ...completedRewatch, episodes: 10, episodesWatched: 5, status: "Currently watching", rewatching: false }, 47, { ignoreOutOfRangeEpisode: false }),
		).toBe(false);
	});

	test("asks before jumping past the next episode", () => {
		const watching = { ...completedRewatch, episodesWatched: 3, status: "Currently watching", rewatching: false };
		expect(isSkipAhead(watching, 4)).toBe(false);
		expect(isSkipAhead(watching, 9)).toBe(true);
		// "01-02" starts at the next episode
		expect(isSkipAhead({ ...watching, episodesWatched: 0 }, 1)).toBe(false);
		expect(isSkipAhead(completedRewatch, 1)).toBe(false);
		expect(isSkipAhead(completedRewatch, 5)).toBe(true);
	});

	test("a finished rewatch keeps the original completion date", () => {
		const rewatch = { ...completedRewatch, episodesWatched: 11, dateCompleted: "2020-05-01" };
		expect(progressPayload(rewatch, 12).dateCompleted).toBeUndefined();
		expect(withAppliedProgress(rewatch, 12).dateCompleted).toBe("2020-05-01");
		expect(progressPayload({ ...rewatch, rewatching: false, status: "Currently watching", dateCompleted: null }, 12).dateCompleted).toBe(localIsoDate());
	});

	test("extras never raise the unrecognized notice", () => {
		const settings = { notifyOnUnrecognized: true };
		expect(unrecognizedNotice(null, { extra: true }, settings)).toBe(false);
		expect(unrecognizedNotice(null, { extra: false }, settings)).toBe(true);
	});

	test("patches list progress onto the now playing match", () => {
		const next = withAppliedProgress(
			{
				episodes: 12,
				episodesWatched: 4,
				status: "Currently watching",
				rewatching: false,
				timesRewatched: 0,
				dateStarted: "2026-01-01",
				dateCompleted: null,
			},
			5,
		);
		expect(next.episodesWatched).toBe(5);
		expect(next.status).toBe("Currently watching");
	});
});

test("a long gap between ticks is not counted as watch time", () => {
	expect(watchGapSeconds(10_000, 5_000, 5)).toBe(5);
	// woke up after an hour of sleep: at most three poll intervals count
	expect(watchGapSeconds(3_600_000, 0, 5)).toBe(15);
	expect(watchGapSeconds(1_000, 2_000, 5)).toBe(0);
});

test("becameDue hands over once, not on every step that stays at 0", () => {
	expect(becameDue(1, 0)).toBe(true);
	expect(becameDue(0, 0)).toBe(false);
	expect(becameDue(5, 4)).toBe(false);
});

test("the wait for the player to close shows only for the playing episode, and not after it was written or skipped", () => {
	const held = { animeId: 20519, episode: 1 };
	expect(isWaitingForExit(held, { animeId: 20519, episode: 1, applied: false })).toBe(true);
	expect(isWaitingForExit(held, { animeId: 20519, episode: 1, applied: true })).toBe(false);
	expect(isWaitingForExit(held, { animeId: 20519, episode: 2, applied: false })).toBe(false);
	expect(isWaitingForExit(held, { animeId: 16417, episode: 1, applied: false })).toBe(false);
	expect(isWaitingForExit(null, { animeId: undefined, episode: null, applied: false })).toBe(false);
});

describe("updateDue", () => {
	const base = { percent: 80, delaySeconds: 120, elapsedSeconds: 30 };
	test("percent rule waits for the player's position, not the delay", () => {
		expect(updateDue({ ...base, rule: "percent", elapsedSeconds: 600, played: { percent: 42, duration: 1420 } })).toEqual({ due: false, remainingSeconds: 540 });
		expect(updateDue({ ...base, rule: "percent", played: { percent: 80, duration: 1420 } })).toEqual({ due: true, remainingSeconds: 0 });
	});
	test("percent rule without progress falls back to the delay that kept counting", () => {
		expect(updateDue({ ...base, rule: "percent", played: null })).toEqual({ due: false, remainingSeconds: 90 });
		expect(updateDue({ ...base, rule: "percent", elapsedSeconds: 120, played: null })).toEqual({ due: true, remainingSeconds: 0 });
	});
	test("time rule ignores the position", () => {
		expect(updateDue({ ...base, rule: "time", played: { percent: 95, duration: 1420 } })).toEqual({ due: false, remainingSeconds: 90 });
	});
});

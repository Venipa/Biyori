import { listStatusSchema } from "../shared/list";
import type { HistoryGroupRow } from "./history-timeline";
import type { HistoryChanges } from "./schemas/history-changes";

export type ExampleSource = {
	id: number;
	title: string;
	coverUrl: string | null;
	status: string;
	episodesWatched: number;
	/** ISO time of the list entry's last change */
	lastUpdated: string | null;
};

const HOUR = 60 * 60 * 1000;

function startOfLocalDay(time: number): number {
	const date = new Date(time);
	return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Make-believe history for the empty History page, built from the list's most recently updated titles:
 * two entries earlier today and two yesterday (whatever the time of day), one of each kind of change. Never stored. */
export function exampleHistoryRows(list: readonly ExampleSource[], now: number): HistoryGroupRow[] {
	const picks = [...list].sort((a, b) => (b.lastUpdated ?? "").localeCompare(a.lastUpdated ?? "")).slice(0, 4);
	const row = (pick: ExampleSource, time: number, changes: HistoryChanges, episodes?: HistoryGroupRow["episodes"]): HistoryGroupRow => ({
		ids: [`example-${pick.id}`],
		animeId: pick.id,
		title: pick.title,
		coverUrl: pick.coverUrl ?? "",
		time,
		changes,
		episodes,
	});
	const next = (pick: ExampleSource) => Math.max(1, pick.episodesWatched);
	const today = startOfLocalDay(now);
	const sinceMidnight = Math.max(now - today, 2);
	const times = [today + sinceMidnight * 0.8, today + sinceMidnight * 0.4, today - 2 * HOUR, today - 5 * HOUR];
	const shapes = [
		(pick: ExampleSource) => row(pick, times[0], { episode: next(pick) }, { from: next(pick), to: next(pick), count: 1 }),
		(pick: ExampleSource) => {
			const status = listStatusSchema.safeParse(pick.status);
			return status.success ? row(pick, times[1], { status: status.data }) : row(pick, times[1], { episode: next(pick) }, { from: next(pick), to: next(pick), count: 1 });
		},
		(pick: ExampleSource) => row(pick, times[2], { score: 8 }),
		(pick: ExampleSource) => row(pick, times[3], { episode: next(pick) }, { from: next(pick), to: next(pick) + 1, count: 2 }),
	];
	return picks.map((pick, index) => shapes[index](pick));
}

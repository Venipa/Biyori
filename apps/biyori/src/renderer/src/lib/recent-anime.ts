import { useMemo, useSyncExternalStore } from "react";
import { trpc } from "@/mainview/trpc";

const STORAGE_KEY = "biyori.recent-anime";
const MAX_RECENT = 8;

let ids: number[] = readStored();
const listeners = new Set<() => void>();

function readStored(): number[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
		return Array.isArray(parsed) ? parsed.filter((id): id is number => Number.isInteger(id) && id > 0).slice(0, MAX_RECENT) : [];
	} catch {
		return [];
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Anime the info view was opened for, newest first (kept on this device). */
export function rememberOpenedAnime(id: number): void {
	if (ids[0] === id) {
		return;
	}
	ids = [id, ...ids.filter((item) => item !== id)].slice(0, MAX_RECENT);
	localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
	for (const listener of listeners) {
		listener();
	}
}

export function useRecentAnimeIds(): readonly number[] {
	return useSyncExternalStore(
		subscribe,
		() => ids,
		() => ids,
	);
}

/** Shows you opened or played recently; search ranks them slightly higher. */
export function useHistoryIds(): ReadonlySet<number> {
	const opened = useRecentAnimeIds();
	const plays = trpc.history.recentPlays.useQuery(undefined, { staleTime: 60_000 }).data?.plays;
	// stable identity: callers use it as a memo dependency, a new Set every render re-renders the results table forever
	return useMemo(() => new Set([...opened, ...(plays ?? []).map((play) => play.animeId)]), [opened, plays]);
}

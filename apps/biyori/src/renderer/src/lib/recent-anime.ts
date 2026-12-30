import { useMemo, useSyncExternalStore } from "react";
import { z } from "zod";
import { readStored } from "@/mainview/lib/use-stored-state";
import { trpc } from "@/mainview/trpc";

const STORAGE_KEY = "biyori.recent-anime";
const MAX_RECENT = 8;
const NONE: readonly number[] = [];

/** By list service: an id is a different title, or none, on another one. */
const recentSchema = z.record(z.string(), z.array(z.number().int().positive()));

let recent = readStored(localStorage, STORAGE_KEY, recentSchema, {});
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** Anime the info view was opened for on `service`, newest first (kept on this device). */
export function rememberOpenedAnime(service: string, id: number): void {
	const ids = recent[service] ?? NONE;
	if (ids[0] === id) {
		return;
	}
	recent = { ...recent, [service]: [id, ...ids.filter((item) => item !== id)].slice(0, MAX_RECENT) };
	localStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
	for (const listener of listeners) {
		listener();
	}
}

/** Recently opened on the active service; empty until that is known. */
export function useRecentAnimeIds(): readonly number[] {
	const service = trpc.account.status.useQuery().data?.service;
	const read = () => (service ? recent[service] : undefined) ?? NONE;
	return useSyncExternalStore(subscribe, read, read);
}

/** Shows you opened or played recently; search ranks them slightly higher. */
export function useHistoryIds(): ReadonlySet<number> {
	const opened = useRecentAnimeIds();
	const plays = trpc.history.recentPlays.useQuery(undefined, { staleTime: 60_000 }).data?.plays;
	// stable identity: callers use it as a memo dependency, a new Set every render re-renders the results table forever
	return useMemo(() => new Set([...opened, ...(plays ?? []).map((play) => play.animeId)]), [opened, plays]);
}

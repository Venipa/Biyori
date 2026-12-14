import type { RouterHistory } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

type HistoryAction = Parameters<Parameters<RouterHistory["subscribe"]>[0]>[0]["action"]["type"];

/** Furthest history index Forward can reach: a push cuts the forward trail, any other move keeps it. */
export function forwardTop(top: number, index: number, action: HistoryAction): number {
	return action === "PUSH" ? index : Math.max(top, index);
}

type HistoryNav = { canBack: boolean; canForward: boolean };

const tracked = new WeakMap<RouterHistory, { top: number; snapshot: HistoryNav; listeners: Set<() => void> }>();

function track(history: RouterHistory) {
	let entry = tracked.get(history);
	if (!entry) {
		const index = history.location.state.__TSR_index ?? 0;
		const created = { top: index, snapshot: { canBack: index > 0, canForward: false }, listeners: new Set<() => void>() };
		// one subscription per history for the app's lifetime: the trail must be known before any button mounts
		history.subscribe(({ location, action }) => {
			const at = location.state.__TSR_index ?? 0;
			created.top = forwardTop(created.top, at, action.type);
			created.snapshot = { canBack: at > 0, canForward: at < created.top };
			for (const listener of created.listeners) {
				listener();
			}
		});
		tracked.set(history, created);
		entry = created;
	}
	return entry;
}

/** The same answer as useHistoryNav, outside React (mouse side buttons, Alt+arrows). */
export function historyNav(history: RouterHistory): HistoryNav {
	return track(history).snapshot;
}

/** Back or forward, never out of the app's own history (mouse side buttons, Alt+arrows, trackpad swipe). */
export function stepHistory(history: RouterHistory, forward: boolean): void {
	const nav = historyNav(history);
	if (!(forward ? nav.canForward : nav.canBack)) {
		return;
	}
	if (forward) {
		history.forward();
	} else {
		history.back();
	}
}

/** Whether Back and Forward have somewhere to go in this window's history. */
export function useHistoryNav(history: RouterHistory): HistoryNav {
	const entry = track(history);
	return useSyncExternalStore(
		(listener) => {
			entry.listeners.add(listener);
			return () => entry.listeners.delete(listener);
		},
		() => entry.snapshot,
	);
}

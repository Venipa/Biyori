import { type ScrollGestureEvent, watchScrollGestures } from "./track/hana-client";

type Listener = (event: ScrollGestureEvent) => void;
const listeners = new Set<Listener>();
/** kept for the app's lifetime: dropping the handle would remove the native monitor */
let monitor: { close(): void } | null = null;

/** macOS trackpad scroll phases for swipe navigation; the native monitor starts with the first listener. */
export function onScrollGesture(listener: Listener): () => void {
	if (process.platform !== "darwin") {
		return () => {};
	}
	listeners.add(listener);
	monitor ??= watchScrollGestures((event) => {
		for (const each of listeners) {
			each(event);
		}
	});
	return () => {
		listeners.delete(listener);
	};
}

/** Removes the native monitor (app quit). */
export function stopScrollGestures(): void {
	monitor?.close();
	monitor = null;
	listeners.clear();
}

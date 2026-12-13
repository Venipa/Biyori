type Listener = () => void;
const listeners = new Set<Listener>();

/** Asks the main window to show Settings (from the tray, which has no renderer of its own). */
export function requestOpenSettings(): void {
	for (const listener of listeners) {
		listener();
	}
}

export function onOpenSettings(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

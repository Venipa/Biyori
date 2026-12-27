type Listener = () => void;

const listeners = new Set<Listener>();
let unsaved = false;
let frozen = false;
let resume: (() => void) | null = null;

/** The window reports whether it holds unsaved edits or a reply that is not posted; the text itself stays there. */
export function setUnsaved(value: boolean): void {
	unsaved = value;
}

/** A window that does not respond cannot ask, so it must not hold up quitting until it is back. */
export function setWindowFrozen(value: boolean): void {
	frozen = value;
}

/** The window shows its dialogs on this. */
export function onAskUnsaved(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/** True when the window asks first: `then` runs once everything is saved or discarded, and never if the user stays. */
export function askUnsaved(then: () => void): boolean {
	if (!unsaved || frozen || listeners.size === 0) {
		return false;
	}
	resume = then;
	for (const listener of listeners) {
		listener();
	}
	return true;
}

/** Every dialog was answered with leaving. */
export function unsavedAnswered(): void {
	unsaved = false;
	const go = resume;
	resume = null;
	go?.();
}

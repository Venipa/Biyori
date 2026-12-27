const listeners = new Set<() => void>();
let held = 0;

function change(by: number): void {
	held += by;
	for (const listener of listeners) {
		listener();
	}
}

/** Call while a form holds unsaved edits; quitting and reloading ask until the returned function runs. */
export function holdUnsaved(): () => void {
	change(1);
	return () => change(-1);
}

export const hasUnsavedForms = () => held > 0;

export function subscribeUnsavedForms(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

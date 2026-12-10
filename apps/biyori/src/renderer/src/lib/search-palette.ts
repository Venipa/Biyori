import { useSyncExternalStore } from "react";

let open = false;
const listeners = new Set<() => void>();

export function setSearchPaletteOpen(next: boolean): void {
	if (open === next) {
		return;
	}
	open = next;
	for (const listener of listeners) {
		listener();
	}
}

export function useSearchPaletteOpen(): boolean {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		() => open,
		() => open,
	);
}

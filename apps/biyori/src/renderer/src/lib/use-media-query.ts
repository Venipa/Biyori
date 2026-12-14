import { useSyncExternalStore } from "react";

/** Live result of a CSS media query (window width is in CSS px, so it follows the app zoom). */
export function useMediaQuery(query: string): boolean {
	return useSyncExternalStore(
		(onChange) => {
			const list = window.matchMedia(query);
			list.addEventListener("change", onChange);
			return () => list.removeEventListener("change", onChange);
		},
		() => window.matchMedia(query).matches,
	);
}

/** Below this the sidebar folds to an icon rail (keep in step with the title bar's max-[900px] variants). */
export const NAV_RAIL_QUERY = "(max-width: 1099.98px)";

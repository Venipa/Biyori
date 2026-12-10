import { useEffect } from "react";
import { cssFontFamily, fontFamilies } from "@/lib/font-family";
import { trpc } from "@/mainview/trpc";

/** Sets the UI font (index.css --font-sans reads --app-font); "" falls back to the system font. */
export function applyAppFont(name: string): void {
	const style = document.documentElement.style;
	if (name) {
		style.setProperty("--app-font", cssFontFamily(name));
	} else {
		style.removeProperty("--app-font");
	}
}

export function useSyncAppFont(): void {
	const font = trpc.settings.get.useQuery(undefined, { select: (settings) => settings.uiFont });
	const value = font.data ?? "";
	useEffect(() => {
		applyAppFont(value);
	}, [value]);
}

type LocalFontsWindow = Window & { queryLocalFonts?: () => Promise<{ family: string }[]> };

let familiesPromise: Promise<string[]> | null = null;

/** Installed font families, queried once per session; a failed query is retried on the next call. */
export function loadFontFamilies(): Promise<string[]> {
	const query = (window as LocalFontsWindow).queryLocalFonts;
	familiesPromise ??= query ? query().then(fontFamilies) : Promise.reject(new Error("queryLocalFonts unavailable"));
	familiesPromise.catch(() => {
		familiesPromise = null;
	});
	return familiesPromise;
}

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

/** Sets the root font size in rem; 1 (16px) clears it. */
export function applyAppFontSize(rem: number): void {
	const style = document.documentElement.style;
	if (rem === 1) {
		style.removeProperty("font-size");
	} else {
		style.setProperty("font-size", `${rem}rem`);
	}
}

export function useSyncAppFont(): void {
	const settings = trpc.settings.get.useQuery(undefined, { select: (value) => ({ font: value.uiFont, size: value.uiFontSize }) });
	const font = settings.data?.font ?? "";
	const size = settings.data?.size ?? 1;
	useEffect(() => {
		applyAppFont(font);
	}, [font]);
	useEffect(() => {
		applyAppFontSize(size);
	}, [size]);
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

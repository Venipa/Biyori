import type { TitleLanguage } from "./schemas/app-settings";

/** What the signed-in account is set to on its service; null where the service doesn't say. */
export type ServicePrefs = { titleLanguage: TitleLanguage | null; showAdult: boolean | null; ratingSystem: string | null };

/** AniList (ROMAJI, ENGLISH_STYLISED, …) and Kitsu (canonical, romanized, english) title settings in Biyori's terms. */
export function titleLanguageFromService(raw: string | null | undefined): TitleLanguage | null {
	switch (raw?.toLowerCase().replace(/_stylised$/, "")) {
		// Kitsu's "canonical" is its own pick per title, almost always the romanized one
		case "romaji":
		case "romanized":
		case "canonical":
			return "Romaji";
		case "english":
			return "English";
		case "native":
			return "Native";
		default:
			return null;
	}
}

export type PrefDiff = { key: "titleLanguage"; service: TitleLanguage; biyori: TitleLanguage } | { key: "showAdult"; service: boolean; biyori: boolean };

/** Settings where the service says something different from Biyori. */
export function prefDiffs(prefs: ServicePrefs | null, settings: { titleLanguage: TitleLanguage; showAdult: boolean }): PrefDiff[] {
	const diffs: PrefDiff[] = [];
	if (prefs?.titleLanguage && prefs.titleLanguage !== settings.titleLanguage) {
		diffs.push({ key: "titleLanguage", service: prefs.titleLanguage, biyori: settings.titleLanguage });
	}
	if (prefs?.showAdult != null && prefs.showAdult !== settings.showAdult) {
		diffs.push({ key: "showAdult", service: prefs.showAdult, biyori: settings.showAdult });
	}
	return diffs;
}

/** The settings patch that takes over the given differences. */
export function prefsPatch(diffs: PrefDiff[]): { titleLanguage?: TitleLanguage; showAdult?: boolean } {
	return Object.fromEntries(diffs.map((diff) => [diff.key, diff.service]));
}

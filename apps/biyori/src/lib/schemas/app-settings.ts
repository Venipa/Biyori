import { parseUiLocale, UI_LOCALE_IDS } from "@biyori/translations/ui-locales";
import { z } from "zod";
import { listStatusSchema } from "../../shared/list";
import { parseUpdateChannel } from "../../shared/updater";
import { normalizeFolderPath } from "../folder-path";
import { LIBRARY_KINDS } from "../library-kind";
import { defaultMediaPlayerIds, defaultStreamingProviderIds } from "../recognition-catalog";
import { isTorrentFeedUrl } from "../torrent-feeds";
import { folderRuleSchema } from "./folder-rule";
import { anilistSeasonNameSchema, seasonGroupBySchema, seasonSortBySchema, seasonViewAsSchema } from "./seasons";
import { torrentFilterSchema, torrentFiltersFileDefaultValues } from "./torrent-filter";

export const CONTINUE_WATCHING_STALE_DAYS = [7, 14, 30, 60, 90] as const;

export const titleLanguageSchema = z.enum(["Romaji", "English", "Native"]);
export type TitleLanguage = z.infer<typeof titleLanguageSchema>;
export const torrentActionSchema = z.enum(["notify", "download"]);
export const torrentAppModeSchema = z.enum(["default", "custom"]);
export const torrentSortBySchema = z.enum(["episode_number", "release_date"]);
export const torrentSortOrderSchema = z.enum(["ascending", "descending"]);
export const defaultServiceSchema = z.enum(["anilist", "myanimelist", "kitsu"]);
export const nowPlayingViewSchema = z.enum(["cards", "table"]);
// "rich" was replaced by "posters"; stored legacy or unknown values fall back to posters
export const animeListViewAsSchema = z.preprocess((value) => (value === undefined || value === "compact" ? value : "posters"), z.enum(["compact", "posters"]));
export type DefaultService = z.infer<typeof defaultServiceSchema>;
export type NowPlayingView = z.infer<typeof nowPlayingViewSchema>;
export type AnimeListViewAs = z.infer<typeof animeListViewAsSchema>;
/** Minimum poster width; posters stretch to fill the row and a column is added once another fits. */
export const animeListPosterSizeSchema = z.enum(["s", "m", "l", "xl"]);
export {
	anilistSeasonNameSchema,
	seasonGroupBySchema,
	seasonSortBySchema,
	seasonViewAsSchema,
} from "./seasons";

/** Empty (off) or an http(s) URL with a host. */
export function isWebhookUrl(value: string): boolean {
	if (!value) {
		return true;
	}
	try {
		const url = new URL(value);
		return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
	} catch {
		return false;
	}
}

/** Sidebar pages the user can hide. Home, the lists and Settings always stay. */
export type HideableSidebarPage = "storage" | "history" | "statistics" | "calendar" | "seasons" | "torrents";

export const linuxDisplayServerSchema = z.enum(["auto", "x11", "wayland"]);
export type LinuxDisplayServer = z.infer<typeof linuxDisplayServerSchema>;

export const firstDayOfWeekSchema = z.enum(["monday", "sunday"]);
export type FirstDayOfWeek = z.infer<typeof firstDayOfWeekSchema>;

export const appSettingsSchema = z.object({
	defaultService: defaultServiceSchema,
	titleLanguage: titleLanguageSchema,
	defaultAddToListStatus: listStatusSchema.default("Plan to watch"),
	autostart: z.boolean().default(false),
	autostartTray: z.boolean().default(false),
	closeToTray: z.boolean().default(true),
	hiddenTitleSections: z.array(z.string()).default([]),
	/** read through `orderTitleSections`; empty = default order */
	titleSectionOrder: z.array(z.string()).default([]),
	hiddenSidebarPages: z.array(z.string()).default([]),
	dimWatchedRecommendations: z.boolean().default(false),
	sendCrashReports: z.boolean().default(true),
	externalLinks: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	libraryFolders: z.array(
		z.object({
			path: z.preprocess((value) => (typeof value === "string" ? normalizeFolderPath(value) : value), z.string().min(1, "common.required")),
			/** unset = series */
			kind: z.enum(LIBRARY_KINDS).optional().catch(undefined),
		}),
	),
	/** series folders the scanner must not match; managed by the library folder editor */
	/** folders, and single files the user ignored */
	ignoredFolders: z.array(z.object({ path: z.string().min(1) })),
	/** files library scans leave out: .plexignore style patterns, one per line */
	ignoredFilePatterns: z.string().default(""),
	/** per-folder episode routing (split cours, specials); managed by the library folder editor */
	folderRules: z.array(folderRuleSchema),
	realtimeMonitor: z.boolean(),
	episodeScanEnabled: z.boolean(),
	episodeScanIntervalMinutes: z.coerce.number().int().min(5).max(1440),
	continueWatchingStaleDays: z.coerce.number().int().min(1).max(365),
	continueWatchingPlanned: z.boolean().default(false),
	ignoreOutsideLibrary: z.boolean(),
	ignoreOutOfRangeEpisode: z.boolean().default(false),
	recognitionDelaySeconds: z.coerce.number().int().min(0, "common.required"),
	/** "percent": connected players update at updatePercent; the delay is the fallback for the others */
	updateRule: z.enum(["time", "percent"]).catch("time").default("time"),
	// 100 is never reached: mpv stops a frame early or closes the file
	updatePercent: z.coerce.number().int().min(1, "common.required").max(99).default(80),
	/** connection id -> pipe or socket path; missing or empty = Auto */
	playerConnectionAddresses: z.record(z.string(), z.string().trim().max(300)).catch({}).default({}),
	/** experimental: connected players skip openings and endings */
	skipSections: z.boolean().default(false),
	skipMode: z.enum(["button", "auto"]).catch("button").default("button"),
	skipOpenings: z.boolean().default(true),
	skipEndings: z.boolean().default(true),
	askToConfirmUpdate: z.boolean(),
	enableRecognition: z.boolean(),
	enableMediaPlayerDetection: z.boolean().default(true),
	enableStreamingDetection: z.boolean().default(false),
	enabledMediaPlayers: z.array(z.string()).default(defaultMediaPlayerIds()),
	enabledStreamingProviders: z.array(z.string()).default(defaultStreamingProviderIds()),
	customMediaPlayers: z
		.array(z.object({ id: z.string().min(1).max(64), name: z.string().trim().min(1).max(60), process: z.string().trim().min(1).max(100) }))
		.max(50)
		.default([]),
	customStreamingProviders: z
		.array(z.object({ id: z.string().min(1).max(64), name: z.string().trim().min(1).max(60), address: z.string().trim().max(200) }))
		.max(50)
		.default([]),
	notifyOnRecognized: z.boolean().default(true),
	notifyOnUnrecognized: z.boolean().default(true),
	goToNowPlayingOnRecognized: z.boolean().default(true),
	goToNowPlayingOnUnrecognized: z.boolean().default(false),
	playerMustBeInFocus: z.boolean().default(false),
	rssFeedUrl: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string().refine(isTorrentFeedUrl, "common.enterValidUrl")),
	rssSearchUrl: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string().refine(isTorrentFeedUrl, "common.enterValidUrl")),
	checkTorrentsAutomatically: z.boolean(),
	torrentCheckIntervalMinutes: z.coerce.number().int().min(10).max(3600),
	newTorrentAction: torrentActionSchema,
	torrentAppMode: torrentAppModeSchema.default("default"),
	torrentAppOpen: z.boolean().default(true),
	torrentAppPath: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	torrentUseAnimeFolder: z.boolean().default(true),
	torrentFallbackOnFolder: z.boolean().default(false),
	torrentCreateSubfolder: z.boolean().default(false),
	torrentDownloadDir: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	torrentFileDownloadPath: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	torrentFlareSolverrUrl: z.preprocess((value) => (typeof value === "string" ? value.trim() : ""), z.string().refine(isTorrentFeedUrl, "common.enterValidUrl")),
	torrentDownloadSortBy: torrentSortBySchema.default("episode_number"),
	torrentDownloadSortOrder: torrentSortOrderSchema.default("ascending"),
	// 0 = unlimited; below 500 a trimmed feed item comes back as new on the next poll
	torrentArchiveMaxCount: z.coerce
		.number()
		.int()
		.min(0)
		.transform((value) => (value > 0 && value < 500 ? 500 : value))
		.default(1000),
	ignoredStrings: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	waitUntilPlayerExits: z.boolean().default(false),
	updateRichPresence: z.boolean(),
	showElapsedTime: z.boolean(),
	discordShowButton: z.boolean().catch(true).default(true),
	discordShowAccount: z.boolean().catch(true).default(true),
	discordStatusName: z.enum(["title", "app"]).catch("title").default("title"),
	enableHttp: z.boolean(),
	httpPort: z.coerce.number().int().min(1).max(65535),
	discordApplicationId: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	webhookUrl: z.preprocess((value) => (typeof value === "string" ? value.trim() : ""), z.string().refine(isWebhookUrl, "common.enterValidUrl")),
	/** Linux only: Chromium's display server backend, read once at startup */
	linuxDisplayServer: linuxDisplayServerSchema.catch("auto").default("auto"),
	uiZoom: z.coerce.number().int().min(75).max(150).default(100),
	/** installed font family for the UI; "" = system default */
	uiFont: z.string().max(200).default(""),
	/** root font size in rem (settings show it as 10-16 px); every rem-based size scales with it */
	uiFontSize: z.coerce.number().min(0.625).max(1).default(1),
	/** weeks in the calendar, the date pickers and Statistics start on this day */
	firstDayOfWeek: firstDayOfWeekSchema.catch("monday").default("monday"),
	uiLocale: z.preprocess(parseUiLocale, z.enum(UI_LOCALE_IDS)),
	updateChannel: z.preprocess((value) => parseUpdateChannel(value), z.enum(["stable", "beta", "alpha"])),
	fileSizeThreshold: z.coerce.number().int().min(0, "common.required"),
	mediaDetectionInterval: z.coerce.number().int().min(0, "common.required"),
	seasonsGroupBy: seasonGroupBySchema.default("airing"),
	seasonsSortBy: seasonSortBySchema.default("date"),
	seasonsViewAs: z.preprocess((value) => (value === "billboard" || value === "skyline" ? "tiles" : value), seasonViewAsSchema).default("tiles"),
	nowPlayingView: nowPlayingViewSchema.default("cards"),
	animeListViewAs: animeListViewAsSchema.default("compact"),
	animeListPosterSize: animeListPosterSizeSchema.catch("m").default("m"),
	seasonsLastSeason: anilistSeasonNameSchema.nullish(),
	seasonsLastYear: z.number().int().nullish(),
	/** adult entries on the list and in search; the list filter can still show them for one visit */
	showAdult: z.boolean().default(false),
	onboardingComplete: z.boolean(),
});

export const settingsFormSchema = appSettingsSchema.extend({
	torrentFilterEnabled: z.boolean().default(true),
	torrentFilters: z.array(torrentFilterSchema),
});
export type AppSettingsInput = z.input<typeof appSettingsSchema>;
export type AppSettings = z.output<typeof appSettingsSchema>;
export type SettingsFormInput = z.input<typeof settingsFormSchema>;
export type SettingsFormValues = z.output<typeof settingsFormSchema>;

function optionalPatchField(schema: z.ZodType): z.ZodType {
	if (schema.def.type === "default" && "removeDefault" in schema && typeof schema.removeDefault === "function") {
		return optionalPatchField(schema.removeDefault());
	}
	return schema.optional();
}

export const appSettingsPatchSchema = z.object(Object.fromEntries(Object.entries(appSettingsSchema.shape).map(([key, field]) => [key, optionalPatchField(field)])));
export type AppSettingsPatch = z.input<typeof appSettingsPatchSchema>;
export const settingsFormPatchSchema = z.object(Object.fromEntries(Object.entries(settingsFormSchema.shape).map(([key, field]) => [key, optionalPatchField(field)])));
export type SettingsFormPatch = z.input<typeof settingsFormPatchSchema>;

export const appSettingsDefaultValues: AppSettingsInput = {
	defaultService: "anilist",
	titleLanguage: "Romaji",
	defaultAddToListStatus: "Plan to watch",
	autostart: false,
	autostartTray: false,
	closeToTray: true,
	hiddenTitleSections: [],
	titleSectionOrder: [],
	hiddenSidebarPages: [],
	dimWatchedRecommendations: false,
	sendCrashReports: true,
	externalLinks: "Hibari|https://hb.wopian.me\nAniChart|http://anichart.net/airing",
	libraryFolders: [],
	ignoredFolders: [],
	ignoredFilePatterns: "",
	folderRules: [],
	realtimeMonitor: true,
	episodeScanEnabled: true,
	episodeScanIntervalMinutes: 15,
	continueWatchingStaleDays: 30,
	continueWatchingPlanned: false,
	ignoreOutsideLibrary: true,
	ignoreOutOfRangeEpisode: false,
	recognitionDelaySeconds: 120,
	updateRule: "time",
	updatePercent: 80,
	playerConnectionAddresses: {},
	skipSections: false,
	skipMode: "button",
	skipOpenings: true,
	skipEndings: true,
	askToConfirmUpdate: true,
	enableRecognition: true,
	enableMediaPlayerDetection: true,
	enableStreamingDetection: false,
	enabledMediaPlayers: defaultMediaPlayerIds(),
	enabledStreamingProviders: defaultStreamingProviderIds(),
	customMediaPlayers: [],
	customStreamingProviders: [],
	notifyOnRecognized: true,
	notifyOnUnrecognized: true,
	goToNowPlayingOnRecognized: true,
	goToNowPlayingOnUnrecognized: false,
	playerMustBeInFocus: false,
	rssFeedUrl: "https://nyaa.si/?page=rss&c=1_2&f=0",
	rssSearchUrl: "https://nyaa.si/?page=rss&c=1_2&f=0&q=%title%",
	checkTorrentsAutomatically: true,
	torrentCheckIntervalMinutes: 60,
	newTorrentAction: "notify",
	torrentAppMode: "default",
	torrentAppOpen: true,
	torrentAppPath: "",
	torrentUseAnimeFolder: true,
	torrentFallbackOnFolder: false,
	torrentCreateSubfolder: false,
	torrentDownloadDir: "",
	torrentFileDownloadPath: "",
	torrentFlareSolverrUrl: "",
	torrentDownloadSortBy: "episode_number",
	torrentDownloadSortOrder: "ascending",
	torrentArchiveMaxCount: 1000,
	ignoredStrings: "",
	waitUntilPlayerExits: false,
	updateRichPresence: true,
	showElapsedTime: true,
	discordShowButton: true,
	discordShowAccount: true,
	discordStatusName: "title",
	enableHttp: false,
	httpPort: 17464,
	discordApplicationId: "",
	webhookUrl: "",
	linuxDisplayServer: "auto",
	uiZoom: 100,
	uiFont: "",
	uiFontSize: 1,
	firstDayOfWeek: "monday",
	uiLocale: "en",
	updateChannel: "stable",
	fileSizeThreshold: 10485760,
	mediaDetectionInterval: 5,
	seasonsGroupBy: "airing",
	seasonsSortBy: "date",
	seasonsViewAs: "tiles",
	nowPlayingView: "cards",
	animeListViewAs: "compact",
	animeListPosterSize: "m",
	seasonsLastSeason: null,
	seasonsLastYear: null,
	showAdult: false,
	onboardingComplete: false,
};

export const settingsFormDefaultValues: SettingsFormInput = {
	...appSettingsDefaultValues,
	torrentFilterEnabled: torrentFiltersFileDefaultValues.enabled,
	torrentFilters: torrentFiltersFileDefaultValues.filters,
};

export function resolveOnboardingComplete(value: unknown): boolean {
	if (value == null || typeof value !== "object") {
		return false;
	}
	const record = value as Record<string, unknown>;
	if (typeof record.onboardingComplete === "boolean") {
		return record.onboardingComplete;
	}
	return true;
}

const LEGACY_TORRENT_KEYS = ["torrentWatchingOnly", "torrentDiscardNotInList", "torrentDiscardAnimeIds"] as const;

function omitLegacyTorrentKeys(record: Record<string, unknown>): Record<string, unknown> {
	const next = { ...record };
	for (const key of LEGACY_TORRENT_KEYS) {
		delete next[key];
	}
	return next;
}

export function parseAppSettings(value: unknown): AppSettings {
	if (value == null) {
		return appSettingsSchema.parse(appSettingsDefaultValues);
	}
	const direct = appSettingsSchema.safeParse(value);
	if (direct.success) {
		return direct.data;
	}
	const record = omitLegacyTorrentKeys(typeof value === "object" ? (value as Record<string, unknown>) : {});
	const merged = {
		...appSettingsDefaultValues,
		...record,
		libraryFolders: Array.isArray(record.libraryFolders) ? record.libraryFolders : appSettingsDefaultValues.libraryFolders,
		ignoredFolders: Array.isArray(record.ignoredFolders) ? record.ignoredFolders : appSettingsDefaultValues.ignoredFolders,
		folderRules: Array.isArray(record.folderRules) ? record.folderRules : appSettingsDefaultValues.folderRules,
		enabledMediaPlayers: Array.isArray(record.enabledMediaPlayers) ? record.enabledMediaPlayers : appSettingsDefaultValues.enabledMediaPlayers,
		enabledStreamingProviders: Array.isArray(record.enabledStreamingProviders) ? record.enabledStreamingProviders : appSettingsDefaultValues.enabledStreamingProviders,
		onboardingComplete: resolveOnboardingComplete(record),
	};
	const parsed = appSettingsSchema.safeParse(merged);
	if (parsed.success) {
		return parsed.data;
	}
	// Reset only the invalid keys to defaults so one bad scalar does not wipe libraryFolders/folderRules.
	const bad = new Set(parsed.error.issues.map((i) => i.path[0]).filter((k): k is string => typeof k === "string"));
	const pruned = Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, bad.has(k) ? (appSettingsDefaultValues as Record<string, unknown>)[k] : v]));
	const retry = appSettingsSchema.safeParse(pruned);
	if (retry.success) {
		return retry.data;
	}
	return appSettingsSchema.parse(appSettingsDefaultValues);
}

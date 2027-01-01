import type { LucideIcon } from "lucide-react";
import { AppWindowIcon, DownloadIcon, FolderIcon, GlobeIcon, ScanEyeIcon, Share2Icon, SkipForwardIcon, SlidersHorizontalIcon } from "lucide-react";

export type SettingsNavChild = {
	id: string;
};

export type SettingsNavSection = {
	id: string;
	icon: LucideIcon;
	children?: readonly SettingsNavChild[];
};

export const settingsSections = [
	{ id: "services", icon: GlobeIcon },
	{ id: "library", icon: FolderIcon },
	{ id: "application", icon: AppWindowIcon },
	{
		id: "recognition",
		icon: ScanEyeIcon,
		children: [{ id: "general" }, { id: "sources" }],
	},
	{ id: "playback", icon: SkipForwardIcon },
	{ id: "sharing", icon: Share2Icon },
	{
		id: "torrents",
		icon: DownloadIcon,
		children: [{ id: "general" }, { id: "filters" }],
	},
	{
		id: "advanced",
		icon: SlidersHorizontalIcon,
		children: [{ id: "general" }, { id: "cache" }],
	},
] as const satisfies readonly SettingsNavSection[];

export type SettingsSectionId = (typeof settingsSections)[number]["id"];

export function settingsCardElementId(cardId: string): string {
	return `settings-card-${cardId}`;
}

export function settingsCardFromViewport(cardIds: readonly string[], root: HTMLElement, clicked = ""): string {
	if (cardIds.length === 0) {
		return "";
	}
	const top = root.getBoundingClientRect().top;
	const maxScroll = root.scrollHeight - root.clientHeight;
	if (maxScroll > 0 && root.scrollTop >= maxScroll - 2) {
		// at the bottom the last cards can't reach the top: keep the tab the user clicked while its card is on screen
		const el = clicked && cardIds.includes(clicked) ? document.getElementById(settingsCardElementId(clicked)) : null;
		const rect = el?.getBoundingClientRect();
		if (rect && rect.top >= top && rect.top < root.getBoundingClientRect().bottom) {
			return clicked;
		}
	}
	// the last cards can't scroll to the top, so over the final stretch of scroll the trigger line slides from the top to the bottom of the viewport
	const slide = maxScroll > 0 ? 1 - Math.min(1, (maxScroll - root.scrollTop) / Math.min(root.clientHeight, maxScroll)) : 0;
	const line = top + slide * root.clientHeight;
	let current = cardIds[0] ?? "";
	for (const id of cardIds) {
		const el = document.getElementById(settingsCardElementId(id));
		// Same line scrollIntoView lands the card on (its scroll-margin-top), so a clicked card is active.
		if (el && el.getBoundingClientRect().top <= line + (Number.parseFloat(getComputedStyle(el).scrollMarginTop) || 0) + 1) {
			current = id;
		}
	}
	return current;
}

export function parseSettingsCardSearch(search: Record<string, unknown>): { card?: string } {
	const card = search.card;
	if (typeof card === "string" && card.length > 0) {
		return { card };
	}
	return {};
}

export function settingsSectionHref(sectionId: string, childId?: string): string {
	return childId ? `/app/settings/${sectionId}/${childId}` : `/app/settings/${sectionId}`;
}

export function settingsFirstChildHref(sectionId: string): string {
	const section = settingsSections.find((item) => item.id === sectionId);
	if (!section) {
		return settingsSectionHref(sectionId);
	}
	const child = "children" in section ? section.children[0] : undefined;
	return child ? settingsSectionHref(section.id, child.id) : settingsSectionHref(section.id);
}

export function matchSettingsNav(pathname: string): {
	section: (typeof settingsSections)[number] | undefined;
	child: SettingsNavChild | undefined;
} {
	const section = settingsSections.find((item) => pathname === settingsSectionHref(item.id) || pathname.startsWith(`${settingsSectionHref(item.id)}/`));
	const child = section && "children" in section ? section.children.find((item) => pathname === settingsSectionHref(section.id, item.id)) : undefined;
	return { section, child };
}

export const settingsFieldNav: Record<string, { section: SettingsSectionId; child?: string }> = {
	defaultService: { section: "services" },
	titleLanguage: { section: "application" },
	showAdult: { section: "services" },
	uiZoom: { section: "application" },
	uiFont: { section: "application" },
	uiFontSize: { section: "application" },
	uiLocale: { section: "application" },
	firstDayOfWeek: { section: "application" },
	defaultAddToListStatus: { section: "application" },
	autostart: { section: "application" },
	autostartTray: { section: "application" },
	updateChannel: { section: "application" },
	closeToTray: { section: "application" },
	hiddenTitleSections: { section: "application" },
	titleSectionOrder: { section: "application" },
	hiddenSidebarPages: { section: "application" },
	dimWatchedRecommendations: { section: "application" },
	sendCrashReports: { section: "application" },
	externalLinks: { section: "application" },
	libraryFolders: { section: "library" },
	ignoredFilePatterns: { section: "library" },
	realtimeMonitor: { section: "library" },
	episodeScanEnabled: { section: "library" },
	episodeScanIntervalMinutes: { section: "library" },
	continueWatchingStaleDays: { section: "library" },
	continueWatchingPlanned: { section: "library" },
	ignoreOutsideLibrary: { section: "recognition", child: "general" },
	ignoreOutOfRangeEpisode: { section: "recognition", child: "general" },
	recognitionDelaySeconds: { section: "recognition", child: "general" },
	askToConfirmUpdate: { section: "recognition", child: "general" },
	enableRecognition: { section: "recognition", child: "general" },
	enableMediaPlayerDetection: { section: "recognition", child: "sources" },
	enableStreamingDetection: { section: "recognition", child: "sources" },
	enabledMediaPlayers: { section: "recognition", child: "sources" },
	enabledStreamingProviders: { section: "recognition", child: "sources" },
	customStreamingProviders: { section: "recognition", child: "sources" },
	customMediaPlayers: { section: "recognition", child: "sources" },
	notifyOnRecognized: { section: "recognition", child: "general" },
	notifyOnUnrecognized: { section: "recognition", child: "general" },
	goToNowPlayingOnRecognized: { section: "recognition", child: "general" },
	goToNowPlayingOnUnrecognized: { section: "recognition", child: "general" },
	playerMustBeInFocus: { section: "recognition", child: "general" },
	rssFeedUrl: { section: "torrents", child: "general" },
	rssSearchUrl: { section: "torrents", child: "general" },
	checkTorrentsAutomatically: { section: "torrents", child: "general" },
	torrentCheckIntervalMinutes: { section: "torrents", child: "general" },
	newTorrentAction: { section: "torrents", child: "general" },
	torrentFilterEnabled: { section: "torrents", child: "filters" },
	torrentFilters: { section: "torrents", child: "filters" },
	torrentAppMode: { section: "torrents", child: "general" },
	torrentAppOpen: { section: "torrents", child: "general" },
	torrentAppPath: { section: "torrents", child: "general" },
	torrentUseAnimeFolder: { section: "torrents", child: "general" },
	torrentFallbackOnFolder: { section: "torrents", child: "general" },
	torrentCreateSubfolder: { section: "torrents", child: "general" },
	torrentDownloadDir: { section: "torrents", child: "general" },
	torrentFileDownloadPath: { section: "advanced", child: "general" },
	torrentFlareSolverrUrl: { section: "torrents", child: "general" },
	torrentDownloadSortBy: { section: "torrents", child: "general" },
	torrentDownloadSortOrder: { section: "torrents", child: "general" },
	torrentArchiveMaxCount: { section: "advanced", child: "general" },
	skipSections: { section: "playback" },
	skipMode: { section: "playback" },
	skipOpenings: { section: "playback" },
	skipEndings: { section: "playback" },
	ignoredStrings: { section: "recognition", child: "general" },
	waitUntilPlayerExits: { section: "recognition", child: "general" },
	updateRichPresence: { section: "sharing" },
	showElapsedTime: { section: "sharing" },
	discordShowButton: { section: "sharing" },
	discordShowAccount: { section: "sharing" },
	discordStatusName: { section: "sharing" },
	enableHttp: { section: "sharing" },
	httpPort: { section: "sharing" },
	discordApplicationId: { section: "sharing" },
	webhookUrl: { section: "sharing" },
	linuxDisplayServer: { section: "advanced", child: "general" },
	onboardingComplete: { section: "application" },
	fileSizeThreshold: { section: "advanced", child: "general" },
	mediaDetectionInterval: { section: "advanced", child: "general" },
};

export function settingsFieldHref(field: string): string {
	const nav = settingsFieldNav[field] ?? { section: "application" };
	return settingsSectionHref(nav.section, nav.child);
}

/** Unsaved settings block moves to other app pages; settings pages keep the draft and leaving /app (log out to onboarding) is never held. */
export function settingsLeaveBlocked(dirty: boolean, nextPathname: string): boolean {
	return dirty && nextPathname.startsWith("/app") && !nextPathname.startsWith("/app/settings");
}

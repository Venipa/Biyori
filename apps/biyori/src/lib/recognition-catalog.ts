export type MediaPlayerOption = {
	id: string;
	processes: readonly string[];
};

export type StreamingProviderOption = {
	id: string;
	processes?: readonly string[];
	titlePattern: string;
	urlPattern?: string;
};

export const MEDIA_PLAYERS: readonly MediaPlayerOption[] = [
	{ id: "gom", processes: ["gom", "gomplayer"] },
	{ id: "kmplayer", processes: ["kmplayer"] },
	{ id: "mpc-be", processes: ["mpc-be", "mpc-be64", "mpcbe"] },
	{ id: "mpc-hc", processes: ["mpc-hc", "mpc-hc64", "mpchc"] },
	{ id: "mpc-qt", processes: ["mpc-qt"] },
	{ id: "mpcstar", processes: ["mpcstar"] },
	{ id: "mpdn", processes: ["mpdn"] },
	{ id: "mpv", processes: ["mpv"] },
	{ id: "mpvnet", processes: ["mpvnet"] },
	{ id: "mv2player", processes: ["mv2player"] },
	{ id: "potplayer", processes: ["potplayer", "potplayermini", "potplayermini64"] },
	{ id: "smplayer", processes: ["smplayer"] },
	{ id: "splash", processes: ["splash"] },
	{ id: "splayer", processes: ["splayer"] },
	{ id: "umplayer", processes: ["umplayer"] },
	{ id: "vlc", processes: ["vlc"] },
	{ id: "webtorrent", processes: ["webtorrent", "webtorrent-desktop"] },
	{ id: "winamp", processes: ["winamp"] },
	{ id: "wmplayer", processes: ["wmplayer"] },
	{ id: "zoomplayer", processes: ["zplayer", "zoomplayer"] },
];

export const STREAMING_PROVIDERS: readonly StreamingProviderOption[] = [
	{ id: "adn", titlePattern: "ADN", urlPattern: "animedigitalnetwork\\.fr/video/" },
	{ id: "ann", titlePattern: "Anime News Network", urlPattern: "animenewsnetwork\\.(?:com|cc)/video/" },
	{ id: "bilibili", titlePattern: "Bilibili", urlPattern: "bilibili\\.tv/.+/play/" },
	{ id: "crunchyroll", titlePattern: "Crunchyroll", urlPattern: "crunchyroll\\.com/" },
	{ id: "hidive", titlePattern: "HIDIVE", urlPattern: "hidive\\.com/" },
	{
		id: "jellyfin",
		processes: ["jellyfin", "jellyfinmediaplayer", "jellyfintray"],
		titlePattern: "Jellyfin",
		urlPattern: "jellyfin|:8096|/web/(?:index\\.html)?(?:#!?)?/(?:video|playback|details)|/web/#/",
	},
	{
		id: "plex",
		processes: ["plex", "plexamp"],
		titlePattern: "Plex",
		urlPattern: "plex\\.tv|/web/|localhost:32400|:32400/web",
	},
	{ id: "roku", titlePattern: "Roku", urlPattern: "therokuchannel\\.roku\\.com/watch/" },
	{ id: "tubi", titlePattern: "Tubi", urlPattern: "tubitv\\.com/tv-shows/" },
	{ id: "veoh", titlePattern: "Veoh", urlPattern: "veoh\\.com/watch/" },
	{ id: "viz", titlePattern: "VIZ", urlPattern: "viz\\.com/watch/" },
	{ id: "youtube", titlePattern: "YouTube", urlPattern: "youtube\\.com/watch" },
	{ id: "netflix", titlePattern: "Netflix", urlPattern: "netflix\\.com/(?:watch|title)/" },
];

export const BROWSER_PROCESSES = new Set(["chrome", "msedge", "firefox", "brave", "opera", "chromium", "helium", "zen"]);

export function defaultMediaPlayerIds(): string[] {
	return MEDIA_PLAYERS.map((player) => player.id);
}

export function defaultStreamingProviderIds(): string[] {
	return STREAMING_PROVIDERS.map((provider) => provider.id);
}

/** "https://www.animex.to/watch" -> "animex.to/watch": users type plain text, never a scheme or regex. */
export function cleanSiteAddress(value: string): string {
	return value
		.trim()
		.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "")
		.replace(/^www\./i, "");
}

/** Address bar substring as a hana URL pattern; escaped so user text can't be a slow or broken regex. */
export function siteAddressPattern(address: string): string {
	return address.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "C:\\Apps\\IINA.exe" -> "iina": the process key hana matches on. */
export function cleanProcessName(value: string): string {
	return (value.trim().split(/[\\/]/).pop() ?? "")
		.replace(/\.exe$/i, "")
		.trim()
		.toLowerCase();
}

/** Same rule as hana's process_matches: exact, or the name plus a version suffix ("mpc-hc64"). */
function processCovers(key: string, want: string): boolean {
	return key === want || (key.startsWith(want) && /^[0-9_-]+$/.test(key.slice(want.length)));
}

/** Who already detects this program: a built-in player/provider id, "browser", or one of your own players. */
export function processOwner(process: string, custom: readonly { name: string; process: string }[]): { builtin?: string; custom?: string } | null {
	const key = cleanProcessName(process);
	const builtin = [...MEDIA_PLAYERS, ...STREAMING_PROVIDERS].find((item) => item.processes?.some((want) => processCovers(key, want)));
	if (builtin) {
		return { builtin: builtin.id };
	}
	if ([...BROWSER_PROCESSES].some((want) => processCovers(key, want))) {
		return { builtin: "browser" };
	}
	const own = custom.find((item) => processCovers(key, cleanProcessName(item.process)) || processCovers(cleanProcessName(item.process), key));
	return own ? { custom: own.name } : null;
}

/** For display: "crunchyroll\\.com/" -> ["crunchyroll.com/"]; a pattern with groups stays whole, split only on its top-level "|". */
export function patternParts(pattern: string): string[] {
	const plain = pattern.replaceAll("\\.", ".");
	return /[()]/.test(plain) ? [plain] : plain.split("|");
}

import { docsRoute } from "./shared";

export interface Feature {
	name: string;
	line: string;
	/** Release tag it ships in (for work on master: the upcoming tag). Shown as "Next release" until a release at or past it is published. Older features have none. */
	since?: string;
}

export interface FeatureChapter {
	id: string;
	kanji: string;
	name: string;
	title: string;
	href: string;
	items: Feature[];
}

export const featureChapters: FeatureChapter[] = [
	{
		id: "recognition",
		kanji: "一",
		name: "Recognition",
		title: "Reads what you are watching",
		href: `${docsRoute}/now-playing/`,
		items: [
			{ name: "Linux MPRIS", line: "VLC, mpv, SMPlayer, playlists", since: "v0.13.0" },
			{ name: "Browser address bar", line: "Streaming by URL, tidy tab titles", since: "v0.13.0" },
			{ name: "Custom sites and players", line: "Settings, Recognition (experimental)", since: "v0.13.0" },
			{ name: "Rules", line: "Recognition, sync and webhook rules", since: "v0.13.0" },
			{ name: "57x faster match", line: "3.4 ms to 0.06 ms per check", since: "v0.13.0" },
		],
	},
	{
		id: "accounts",
		kanji: "二",
		name: "Accounts",
		title: "One list, three services",
		href: `${docsRoute}/anilist/`,
		items: [
			{ name: "AniList and MyAnimeList", line: "Sync, scores, rewatches" },
			{ name: "Kitsu", line: "Sign in, link chip, logo", since: "v0.13.1" },
			{ name: "Delta sync", line: "Only changed Kitsu entries", since: "v0.13.1" },
			{ name: "History per account", line: "Kept per service", since: "v0.13.1" },
			{ name: "Sign-in prompt", line: "When the service rejects login", since: "v0.13.1" },
			{ name: "Service settings", line: "Take over adult content and score format", since: "v0.16.0" },
			{ name: "Delta sync everywhere", line: "AniList and MyAnimeList too, hourly while open", since: "v0.16.0" },
			{ name: "AniList history import", line: "Every episode you logged, in the background", since: "v0.17.0" },
			{ name: "Account menu", line: "Sync, switch service, last sync", since: "v0.17.0" },
		],
	},
	{
		id: "library",
		kanji: "三",
		name: "Library",
		title: "Your files, matched",
		href: `${docsRoute}/library/`,
		items: [
			{ name: "Folder editor", line: "Assign, rematch, ignore" },
			{ name: "Poster wall", line: "Status tabs, filter, sort" },
			{ name: "Episode rules", line: "Split cours and specials" },
			{ name: "Grid list, s/m/l tiles", line: "Title over poster", since: "v0.13.0" },
			{ name: "Poster lightbox", line: "Zoom and pan", since: "v0.13.0" },
			{ name: "Fitted list", line: "Columns fit their content, a square per episode", since: "v0.16.0" },
			{ name: "Posters fill the row", line: "s/m/l/xl, a column added once one fits", since: "v0.16.0" },
			{ name: "Manga and novels", line: "Pages from your list service", since: "v0.16.0" },
			{ name: "Statistics page", line: "Watch calendar, taste, habits and themes", since: "v0.17.0" },
		],
	},
	{
		id: "torrents",
		kanji: "四",
		name: "Torrents",
		title: "Feeds without the hammering",
		href: `${docsRoute}/torrents/`,
		items: [
			{ name: "Torrent RSS", line: "One fetch per interval, across restarts", since: "v0.13.0" },
			{ name: "Back-off", line: "Pauses on 429/503, honours Retry-After", since: "v0.13.0" },
			{ name: "FlareSolverr", line: "Optional, for bot-checked feeds", since: "v0.13.1" },
		],
	},
	{
		id: "sharing",
		kanji: "五",
		name: "Sharing",
		title: "Out to the world",
		href: `${docsRoute}/sharing/`,
		items: [
			{ name: "Discord presence", line: "Now playing on your profile" },
			{ name: "Webhooks", line: "JSON when playback starts or stops, and when a list update is saved" },
			{ name: "Now-playing endpoint", line: "127.0.0.1 only" },
			{ name: "Year recap", line: "Story cards to copy or save, 1080p or 4K", since: "v0.17.0" },
		],
	},
];

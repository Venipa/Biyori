/** Build-time constants from scripts/load-docs-env.mjs, injected by vite.config.ts. */
const env = __DOCS__;

export const { repoOwner, repoName, repoTitle, repoUrl, repoBranch } = env;

/** GitHub stargazer count baked in at build time (CI sets `REPO_STARS`). */
export const repoStars = (() => {
	if (!env.repoStars) return null;
	const count = Number.parseInt(env.repoStars, 10);
	return Number.isFinite(count) && count >= 0 ? count : null;
})();

/** Compact star label, e.g. `128` or `1.2k`. */
export function formatStarCount(count: number): string {
	if (count < 1000) return String(count);
	const compact = count / 1000;
	const rounded = compact >= 10 ? Math.round(compact) : Math.round(compact * 10) / 10;
	return `${rounded}k`;
}

/** Display name in nav / metadata (same as REPO_TITLE). */
export const appName = repoTitle;

export const docsRoute = "/docs";
export const docsImageRoute = "/og/docs";
export const docsContentRoute = "/llms.mdx/docs";
export const changelogRoute = "/changelog";

export const siteUrl = env.siteUrl;

export const brandColor = "#3d5aa3";
export const brandColorRgb = "61, 90, 163";

export const appTagline = "Anime list tracker for your desktop";
export const appDescription =
	"Free desktop anime list tracker. Sync AniList, MyAnimeList or Kitsu, scan a local library, match playback, and follow torrent releases on Windows, macOS, and Linux.";

export const docsDescription = "Guides for installing Biyori, list sync (AniList, MyAnimeList, Kitsu), the local library, playback matching, and torrent feeds.";

export const discordUrl = env.discordUrl || undefined;

export const gitConfig = {
	user: repoOwner,
	repo: repoName,
	branch: repoBranch,
};

export const socials = {
	discord: discordUrl
		? {
				handle: "Discord",
				url: discordUrl,
			}
		: null,
	github: {
		handle: repoOwner,
		url: `https://github.com/${repoOwner}`,
	},
} as const;
export const HERO_DOWNLOAD_ID = "hero-download";

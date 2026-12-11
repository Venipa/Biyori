import type { MediaImageKind } from "../../lib/schemas/media-image";

const HOST_PATH = {
	// AniList cover CDN, MyAnimeList's (main_picture urls; MAL has no banners), or Kitsu's (old and new path layouts)
	cover:
		/^(s\d\.anilist\.co\/file\/anilistcdn\/media\/(anime|manga)\/(cover|poster)|cdn\.myanimelist\.net\/images\/(anime|manga)\/|media\.kitsu\.(app|io)\/(anime|manga)\/(poster_images|\d+\/poster_image)\/)/,
	banner: /^(s\d\.anilist\.co\/file\/anilistcdn\/media\/anime\/banner|media\.kitsu\.(app|io)\/anime\/(cover_images|\d+\/cover_image)\/)/,
} as const;

export function isAllowedMediaUrl(kind: MediaImageKind, rawUrl: string): boolean {
	try {
		const url = new URL(rawUrl);
		if (url.protocol !== "https:") {
			return false;
		}
		return HOST_PATH[kind].test(url.hostname + url.pathname);
	} catch {
		return false;
	}
}

export function isAllowedCoverUrl(rawUrl: string): boolean {
	return isAllowedMediaUrl("cover", rawUrl);
}

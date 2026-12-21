import type { MediaImageKind } from "../../lib/schemas/media-image";

// AniList, MyAnimeList (avatars only) and Kitsu
const PROFILE_PATH =
	/^(s\d\.anilist\.co\/file\/anilistcdn\/user\/|cdn\.myanimelist\.net\/(images|s\/common)\/userimages\/|media\.kitsu\.(app|io)\/users?\/|kitsu-production-media\.s3\.[a-z0-9-]+\.backblazeb2\.com\/users?\/)/;

const HOST_PATH = {
	// AniList cover CDN, MyAnimeList's (main_picture urls; MAL has no banners), or Kitsu's (old and new path layouts, and its signed storage links)
	cover:
		/^(s\d\.anilist\.co\/file\/anilistcdn\/media\/(anime|manga)\/(cover|poster)|cdn\.myanimelist\.net\/images\/(anime|manga)\/|media\.kitsu\.(app|io)\/(anime|manga)\/(poster_images|\d+\/poster_image)\/|kitsu-production-media\.s3\.[a-z0-9-]+\.backblazeb2\.com\/(anime|manga)\/poster_image\/)/,
	banner:
		/^(s\d\.anilist\.co\/file\/anilistcdn\/media\/anime\/banner|media\.kitsu\.(app|io)\/anime\/(cover_images|\d+\/cover_image)\/|kitsu-production-media\.s3\.[a-z0-9-]+\.backblazeb2\.com\/anime\/cover_image\/)/,
	avatar: PROFILE_PATH,
	"profile-banner": PROFILE_PATH,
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

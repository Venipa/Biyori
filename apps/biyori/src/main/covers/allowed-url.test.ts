import { describe, expect, test } from "bun:test";
import { isAllowedCoverUrl, isAllowedMediaUrl } from "./allowed-url";

describe("isAllowedMediaUrl", () => {
	test("allows anilist anime and manga covers", () => {
		expect(isAllowedCoverUrl("https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/nx21000-x.jpg")).toBe(true);
		expect(isAllowedCoverUrl("https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx105778-y.jpg")).toBe(true);
		expect(isAllowedCoverUrl("https://s4.anilist.co/file/anilistcdn/media/character/images/x.jpg")).toBe(false);
		expect(isAllowedMediaUrl("banner", "https://s4.anilist.co/file/anilistcdn/media/anime/banner/x.jpg")).toBe(true);
	});

	test("allows myanimelist covers only", () => {
		expect(isAllowedCoverUrl("https://cdn.myanimelist.net/images/anime/1008/98996l.jpg")).toBe(true);
		expect(isAllowedCoverUrl("https://cdn.myanimelist.net/images/userimages/1.jpg")).toBe(false);
		expect(isAllowedCoverUrl("http://cdn.myanimelist.net/images/anime/1008/98996l.jpg")).toBe(false);
	});

	test("allows account pictures only as account pictures", () => {
		const avatar = "https://s4.anilist.co/file/anilistcdn/user/avatar/large/b1-x.png";
		expect(isAllowedMediaUrl("avatar", avatar)).toBe(true);
		expect(isAllowedMediaUrl("cover", avatar)).toBe(false);
		expect(isAllowedMediaUrl("profile-banner", "https://s4.anilist.co/file/anilistcdn/user/banner/b1-x.jpg")).toBe(true);
		expect(isAllowedMediaUrl("avatar", "https://cdn.myanimelist.net/images/userimages/1.jpg?t=1")).toBe(true);
		expect(isAllowedMediaUrl("avatar", "https://media.kitsu.app/users/avatars/1/large.jpg")).toBe(true);
		expect(isAllowedMediaUrl("avatar", "https://example.com/user/avatar/1.png")).toBe(false);
	});

	test("allows kitsu posters and covers only", () => {
		expect(isAllowedCoverUrl("https://kitsu-production-media.s3.us-west-002.backblazeb2.com/anime/poster_image/0a66.jpg?X-Amz-Expires=900")).toBe(true);
		expect(isAllowedMediaUrl("banner", "https://kitsu-production-media.s3.us-west-002.backblazeb2.com/anime/cover_image/0a66.jpg")).toBe(true);
		expect(isAllowedCoverUrl("https://kitsu-production-media.s3.us-west-002.backblazeb2.com/users/avatar/1.jpg")).toBe(false);
		expect(isAllowedCoverUrl("https://media.kitsu.app/anime/poster_images/1/large.jpg")).toBe(true);
		expect(isAllowedCoverUrl("https://media.kitsu.app/anime/48323/poster_image/large-5548db6509abef22a2ee53233c97edc9.jpeg")).toBe(true);
		expect(isAllowedCoverUrl("https://media.kitsu.app/users/avatars/1/large.jpg")).toBe(false);
		expect(isAllowedMediaUrl("banner", "https://media.kitsu.app/anime/1/cover_image/large-88da0208ac7fdd1a978de8b539008bd8.jpeg")).toBe(true);
		expect(isAllowedMediaUrl("banner", "https://media.kitsu.app/anime/cover_images/1/large.jpg")).toBe(true);
	});
});

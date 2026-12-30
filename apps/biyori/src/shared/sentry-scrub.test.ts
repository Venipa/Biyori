import { describe, expect, it } from "bun:test";
import { scrubSentryEvent } from "./sentry-scrub";

describe("scrubSentryEvent", () => {
	it("drops a bearer token that spans line breaks", () => {
		const event = { exception: { values: [{ value: 'Headers.append: "Bearer eyJabc.def-\nghi_jkl.mno\npqr" is an invalid header value.' }] } };
		const value = scrubSentryEvent(event).exception.values[0].value;
		expect(value).toBe('Headers.append: "Bearer [Filtered]" is an invalid header value.');
	});

	it("drops bare JWTs and token query params", () => {
		const event = { message: "jwt eyJhbGci.eyJzdWIi.c2lnbmF0dXJl", breadcrumbs: [{ data: { url: "biyori://anilist/callback#access_token=abc.def&token_type=Bearer" } }] };
		const out = scrubSentryEvent(event);
		expect(out.message).toBe("jwt [Filtered]");
		expect(out.breadcrumbs[0].data.url).toBe("biyori://anilist/callback#access_token=[Filtered]&token_type=Bearer");
	});

	it("drops the account's user id from request urls and log lines", () => {
		const event = {
			breadcrumbs: [
				{ data: { url: "https://kitsu.app/api/edge/library-entries?filter[userId]=4242&filter[kind]=anime" } },
				{ data: { url: "https://kitsu.app/api/edge/library-entries?filter%5BuserId%5D=4242&page%5Boffset%5D=40" } },
				{ message: "switching account { from: 'anilist:4242', to: 'kitsu:4242' }" },
			],
		};
		const out = JSON.stringify(scrubSentryEvent(event));
		expect(out).not.toContain("4242");
		expect(out).toContain("filter[kind]=anime");
		expect(out).toContain("offset%5D=40");
	});

	it.each([
		"https://s4.anilist.co/file/anilistcdn/user/avatar/large/b4242-WonvHAQeCk5L.png",
		"https://s4.anilist.co/file/anilistcdn/user/banner/b4242-OnobXtBoK1hT.jpg",
		"https://cdn.myanimelist.net/images/userimages/4242.jpg?t=1",
		"https://cdn.myanimelist.net/s/common/userimages/4242.jpg",
		"https://media.kitsu.app/users/avatars/4242/large.jpg",
		"https://media.kitsu.app/user/4242/avatar/large.jpg",
		"https://kitsu-production-media.s3.us-west-002.backblazeb2.com/users/avatar/4242.jpg",
		"https://anilist.co/user/4242",
		"https://myanimelist.net/profile/name4242",
	])("drops the account from %s", (url) => {
		expect(scrubSentryEvent({ url }).url).not.toContain("4242");
	});

	it.each([
		"https://api.myanimelist.net/v2/users/@me/animelist?limit=100",
		"https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx4242-abc.jpg",
		"https://kitsu.app/api/edge/anime/4242",
	])("keeps %s", (url) => {
		expect(scrubSentryEvent({ url }).url).toBe(url);
	});
});

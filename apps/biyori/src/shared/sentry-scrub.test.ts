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
});

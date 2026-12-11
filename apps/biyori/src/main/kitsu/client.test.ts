import { afterEach, describe, expect, mock, test } from "bun:test";

// outside Electron: http-stats falls back to global fetch
mock.module("electron", () => ({ shell: { openExternal: () => Promise.resolve() } }));
const { KitsuApiError, kitsuErrorMessage, kitsuRequest } = await import("./client");

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function stubFetch(responses: (() => Response)[]) {
	const calls: { url: string; init?: RequestInit }[] = [];
	globalThis.fetch = mock((input: RequestInfo | URL, init?: RequestInit) => {
		calls.push({ url: String(input), init });
		const next = responses.shift();
		return Promise.resolve(next ? next() : new Response("{}"));
	}) as unknown as typeof fetch;
	return calls;
}

describe("kitsuRequest", () => {
	test("rejects links to another host before sending", async () => {
		const calls = stubFetch([]);
		await expect(kitsuRequest({ path: "https://evil.example/api/edge/anime", token: "t" })).rejects.toBeInstanceOf(KitsuApiError);
		expect(calls).toHaveLength(0);
	});

	test("sends JSON:API headers and waits once on 429", async () => {
		const calls = stubFetch([() => new Response(null, { status: 429, headers: { "Retry-After": "0" } }), () => new Response('{"data":[]}')]);
		expect(await kitsuRequest({ path: "/anime?page[limit]=1", token: "t" })).toEqual({ data: [] });
		expect(calls).toHaveLength(2);
		expect(calls[0].url).toBe("https://kitsu.app/api/edge/anime?page[limit]=1");
		expect(new Headers(calls[0].init?.headers).get("Accept")).toBe("application/vnd.api+json");
		expect(new Headers(calls[0].init?.headers).get("Authorization")).toBe("Bearer t");
	});

	test("second 429 fails with the status", async () => {
		stubFetch([() => new Response(null, { status: 429, headers: { "Retry-After": "0" } }), () => new Response("slow down", { status: 429 })]);
		await expect(kitsuRequest({ path: "/anime" })).rejects.toMatchObject({ status: 429 });
	});

	test("parses JSON:API errors", () => {
		expect(kitsuErrorMessage(422, JSON.stringify({ errors: [{ title: "Invalid", detail: "anime has already been taken" }] }))).toBe("Kitsu 422: anime has already been taken");
		expect(kitsuErrorMessage(502, "Bad gateway")).toBe("Kitsu 502: Bad gateway");
	});
});

import { beforeEach, describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {}, shell: {} }));
const { clearClearanceCache, fetchPastCloudflare, isBotChallenge } = await import("./flaresolverr");

const challenge = () => new Response("<title>Just a moment...</title>", { status: 403, headers: { server: "cloudflare" } });
const ok = () => new Response("<rss/>", { status: 200 });

function setup(responses: Response[]) {
	const sent: Array<{ ua: string | null; credentials?: string }> = [];
	const cookies: Array<{ name: string; value: string; url: string }> = [];
	const solves: unknown[] = [];
	const io = {
		fetch: async (_url: string, init?: RequestInit) => {
			sent.push({ ua: new Headers(init?.headers).get("user-agent"), credentials: init?.credentials });
			return responses.shift() ?? ok();
		},
		solverFetch: async (url: string, init?: RequestInit) => {
			solves.push({ url, body: JSON.parse(String(init?.body)) });
			return Response.json({ status: "ok", solution: { userAgent: "SolverUA", cookies: [{ name: "cf_clearance", value: "abc", domain: ".example.com" }] } });
		},
		setCookie: async (details: { name: string; value: string; url: string }) => {
			cookies.push(details);
		},
	};
	return { io, sent, cookies, solves };
}

beforeEach(clearClearanceCache);

describe("isBotChallenge", () => {
	test("cf-mitigated header on 403/503", async () => {
		expect(await isBotChallenge(new Response("", { status: 403, headers: { "cf-mitigated": "challenge" } }))).toBe(true);
	});
	test("cloudflare server with challenge body", async () => {
		expect(await isBotChallenge(challenge())).toBe(true);
	});
	test("DDoS-Guard 403/503 (nyaa) is a challenge", async () => {
		expect(await isBotChallenge(new Response("", { status: 403, headers: { server: "ddos-guard" } }))).toBe(true);
		expect(await isBotChallenge(new Response("", { status: 503, headers: { server: "DDoS-Guard" } }))).toBe(true);
	});

	test("plain 403, 200 and non-cloudflare 503 are not challenges", async () => {
		expect(await isBotChallenge(new Response("nope", { status: 403, headers: { server: "cloudflare" } }))).toBe(false);
		expect(await isBotChallenge(ok())).toBe(false);
		expect(await isBotChallenge(new Response("Just a moment", { status: 503 }))).toBe(false);
	});
});

describe("fetchPastCloudflare", () => {
	test("no solver passes the challenge response through", async () => {
		const t = setup([challenge()]);
		const response = await fetchPastCloudflare("https://example.com/rss", undefined, "", t.io);
		expect(response.status).toBe(403);
		expect(t.solves).toHaveLength(0);
	});

	test("challenge solves once and retries with the cookie and user agent", async () => {
		const t = setup([challenge(), ok()]);
		const response = await fetchPastCloudflare("https://example.com/rss", undefined, "http://localhost:8191/", t.io);
		expect(response.status).toBe(200);
		expect(t.solves).toEqual([{ url: "http://localhost:8191/v1", body: { cmd: "request.get", url: "https://example.com/rss", maxTimeout: 60000 } }]);
		expect(t.cookies).toEqual([expect.objectContaining({ name: "cf_clearance", value: "abc", url: "https://example.com" })]);
		expect(t.sent).toEqual([
			{ ua: null, credentials: "include" },
			{ ua: "SolverUA", credentials: "include" },
		]);
	});

	test("cached clearance is reused without a second solve", async () => {
		const t = setup([challenge(), ok(), ok()]);
		await fetchPastCloudflare("https://example.com/rss", undefined, "http://localhost:8191", t.io);
		await fetchPastCloudflare("https://example.com/a.torrent", undefined, "http://localhost:8191", t.io);
		expect(t.solves).toHaveLength(1);
		expect(t.sent[2]?.ua).toBe("SolverUA");
	});

	test("still challenged after solving is a clear error", async () => {
		const t = setup([challenge(), challenge()]);
		await expect(fetchPastCloudflare("https://example.com/rss", undefined, "http://localhost:8191", t.io)).rejects.toThrow("still blocks");
	});

	test("after a failed solve the host is not solved again for a while", async () => {
		const t = setup([challenge(), challenge(), challenge()]);
		await expect(fetchPastCloudflare("https://example.com/rss", undefined, "http://localhost:8191", t.io)).rejects.toThrow("still blocks");
		await expect(fetchPastCloudflare("https://example.com/rss", undefined, "http://localhost:8191", t.io)).rejects.toThrow("paused");
		expect(t.solves).toHaveLength(1);
	});
});

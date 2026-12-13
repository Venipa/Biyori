import { expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: { getPath: () => "", getVersion: () => "0.0.0", isPackaged: false }, net: {}, safeStorage: {} }));
const { malUrl } = await import("./client");

test("paging links to another host are refused, so the token stays with MAL", () => {
	expect(malUrl("/users/@me/animelist")).toBe("https://api.myanimelist.net/v2/users/@me/animelist");
	expect(malUrl("https://api.myanimelist.net/v2/users/@me/animelist?offset=100")).toContain("offset=100");
	expect(() => malUrl("https://evil.example/v2/x")).toThrow();
	expect(() => malUrl("https://api.myanimelist.net.evil.example/v2/x")).toThrow();
});

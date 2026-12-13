import { describe, expect, test } from "bun:test";
import { storedAccount } from "./stored-account";

const now = 1_000;

describe("storedAccount", () => {
	test("anilist needs a token that has not expired", () => {
		expect(storedAccount("anilist", { "anilist:5": { accessToken: "a", expiresAt: now + 1 } }, now)).toEqual({ service: "anilist", id: 5 });
		expect(storedAccount("anilist", { "anilist:5": { accessToken: "a", expiresAt: now - 1 } }, now)).toBeNull();
	});
	test("kitsu and mal need a refresh token; dropped logins and other services do not count", () => {
		const tokens = { "kitsu:1": { accessToken: "", expiresAt: 0, refreshToken: "" }, "myanimelist:2": { accessToken: "", expiresAt: 0, refreshToken: "r" } };
		expect(storedAccount("kitsu", tokens, now)).toBeNull();
		expect(storedAccount("myanimelist", tokens, now)).toEqual({ service: "myanimelist", id: 2 });
		expect(storedAccount("anilist", tokens, now)).toBeNull();
	});
});

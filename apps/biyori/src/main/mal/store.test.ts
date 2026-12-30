import { describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {}, shell: {} }));
const file: Record<string, unknown> = {};
mock.module("../stores", () => ({
	accountKey: (ref: { service: string; id: number }) => `${ref.service}:${ref.id}`,
	credentialsStore: { get: (key: string) => file[key], set: (key: string, value: unknown) => (file[key] = value) },
}));
const { MalApiError } = await import("./client");
mock.module("./oauth", () => ({
	refreshMalToken: () => Promise.reject(new MalApiError("MyAnimeList login failed (400)", 400)),
}));
const { readMalAuth, withMalToken, writeMalAuth } = await import("./store");

describe("mal token store", () => {
	test("a rejected refresh token disconnects the account and keeps the profile", async () => {
		file.activeAccount = { service: "myanimelist", id: 7 };
		writeMalAuth({ accessToken: "old", refreshToken: "dead", expiresAt: 0, userId: 7, username: "kumi", avatarUrl: "" });
		await expect(withMalToken(() => Promise.resolve("never"))).rejects.toMatchObject({ status: 401 });
		expect(readMalAuth()).toBeNull();
		expect((file.tokens as Record<string, { username: string }>)["myanimelist:7"].username).toBe("kumi");
	});
});

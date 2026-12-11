import { describe, expect, mock, test } from "bun:test";

// outside Electron: http-stats falls back to global fetch
mock.module("electron", () => ({ shell: { openExternal: () => Promise.resolve() } }));
const { kitsuTokenError, toKitsuTokens } = await import("./oauth");

describe("kitsu oauth", () => {
	test("expiresAt from created_at + expires_in", () => {
		const tokens = toKitsuTokens({ access_token: "a", refresh_token: "r", expires_in: 2_592_000, created_at: 1_700_000_000, token_type: "Bearer", scope: "public" });
		expect(tokens).toEqual({ accessToken: "a", refreshToken: "r", expiresAt: (1_700_000_000 + 2_592_000) * 1000 });
		expect(toKitsuTokens({ access_token: "a", refresh_token: "r", expires_in: 10 }, 1000).expiresAt).toBe(11_000);
	});

	test("invalid_grant is readable and never echoes the body", () => {
		const body = JSON.stringify({ error: "invalid_grant", error_description: "secret-ish" });
		const error = kitsuTokenError(400, body);
		expect(error.status).toBe(400);
		expect(error.message).toContain("password");
		expect(error.message).not.toContain("secret-ish");
		expect(kitsuTokenError(500, "oops").message).toBe("Kitsu login failed (500)");
	});
});

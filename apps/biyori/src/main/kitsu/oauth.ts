import { z } from "zod";
import { trackedFetch } from "../http-stats";
import { KITSU_USER_AGENT, KitsuApiError } from "./client";

const TOKEN_URL = "https://kitsu.app/api/oauth/token";

const tokenResponseSchema = z.object({
	access_token: z.string(),
	refresh_token: z.string(),
	expires_in: z.number(),
	created_at: z.number().optional(),
});

export type KitsuTokens = { accessToken: string; refreshToken: string; expiresAt: number };

export function toKitsuTokens(json: unknown, now = Date.now()): KitsuTokens {
	const token = tokenResponseSchema.parse(json);
	return {
		accessToken: token.access_token,
		refreshToken: token.refresh_token,
		expiresAt: token.created_at ? (token.created_at + token.expires_in) * 1000 : now + token.expires_in * 1000,
	};
}

/** Never echoes the response body: it would only repeat the OAuth error, and the request held the password. */
export function kitsuTokenError(status: number, text: string): KitsuApiError {
	let code = "";
	try {
		code = String((JSON.parse(text) as { error?: unknown }).error ?? "");
	} catch {
		// not JSON
	}
	if (code === "invalid_grant") {
		return new KitsuApiError("Kitsu rejected the login: check the email or username and password (accounts made with a social login need a password set on kitsu.app)", status);
	}
	return new KitsuApiError(`Kitsu login failed (${status})`, status);
}

async function requestToken(body: Record<string, string>): Promise<KitsuTokens> {
	const response = await trackedFetch(TOKEN_URL, {
		method: "POST",
		headers: { "User-Agent": KITSU_USER_AGENT, "Content-Type": "application/json", Accept: "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(20_000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw kitsuTokenError(response.status, text);
	}
	return toKitsuTokens(JSON.parse(text));
}

/** Kitsu only offers the password grant; the password goes to Kitsu once and is never stored. */
export function kitsuPasswordLogin(username: string, password: string): Promise<KitsuTokens> {
	return requestToken({ grant_type: "password", username, password });
}

export function refreshKitsuToken(refreshToken: string): Promise<KitsuTokens> {
	return requestToken({ grant_type: "refresh_token", refresh_token: refreshToken });
}

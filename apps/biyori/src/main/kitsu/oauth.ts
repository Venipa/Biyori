import { z } from "zod";
import { trackedFetch } from "../http-stats";
import { KITSU_USER_AGENT, KitsuApiError } from "./client";

const TOKEN_URL = "https://kitsu.app/api/oauth/token";
// Kitsu's public app credentials (the ones its own clients and Taiga send); not a secret
const CLIENT_ID = "dd031b32d2f56c990b1425efe6c42ad847e7fe3ab46bf1299f05ecd856bdb7dd";
const CLIENT_SECRET = "54d7307928f63414defd96399fc31ba847961ceaecef3a5fd93144e960c0e151";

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
		headers: { "User-Agent": KITSU_USER_AGENT, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
		body: new URLSearchParams({ ...body, client_id: CLIENT_ID, client_secret: CLIENT_SECRET }),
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

import { type AccountRef, accountKey, credentialsStore } from "../stores";
import { KitsuApiError } from "./client";
import { type KitsuTokens, refreshKitsuToken } from "./oauth";

export type KitsuAuth = KitsuTokens & { userId: number; username: string; avatarUrl: string };

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

// one refresh at a time: parallel callers sharing a refresh token could save a stale one
let refreshing: Promise<string> | null = null;

function activeKitsuId(): number | null {
	const active = credentialsStore.get("activeAccount");
	return active?.service === "kitsu" ? active.id : null;
}

export function readKitsuAuth(): KitsuAuth | null {
	const userId = activeKitsuId();
	if (userId == null) {
		return null;
	}
	const token = credentialsStore.get("tokens")?.[accountKey({ service: "kitsu", id: userId })];
	if (!token?.refreshToken) {
		return null;
	}
	return { accessToken: token.accessToken, expiresAt: token.expiresAt, refreshToken: token.refreshToken, userId, username: token.username ?? "", avatarUrl: token.avatarUrl ?? "" };
}

/** Saves tokens + profile; does not change which account is active. */
export function writeKitsuAuth(auth: KitsuAuth): AccountRef {
	const ref: AccountRef = { service: "kitsu", id: auth.userId };
	credentialsStore.set("tokens", {
		...credentialsStore.get("tokens"),
		[accountKey(ref)]: {
			accessToken: auth.accessToken,
			expiresAt: auth.expiresAt,
			refreshToken: auth.refreshToken,
			username: auth.username,
			avatarUrl: auth.avatarUrl,
			scoreFormat: "POINT_10_DECIMAL",
		},
	});
	return ref;
}

/** Valid access token for the active Kitsu account, refreshing when close to expiry. */
async function kitsuAccessToken(force = false): Promise<string | null> {
	const auth = readKitsuAuth();
	if (!auth) {
		return null;
	}
	if (!force && auth.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
		return auth.accessToken;
	}
	refreshing ??= refreshKitsuToken(auth.refreshToken)
		.then((next) => {
			writeKitsuAuth({ ...auth, ...next });
			return next.accessToken;
		})
		.catch((error: unknown) => {
			// invalid_grant: the refresh token is revoked or expired; drop it so the account shows as disconnected
			if (error instanceof KitsuApiError && (error.status === 400 || error.status === 401)) {
				writeKitsuAuth({ ...auth, accessToken: "", refreshToken: "", expiresAt: 0 });
				throw new KitsuApiError("Kitsu login expired, connect the account again", 401);
			}
			throw error;
		})
		.finally(() => {
			refreshing = null;
		});
	return refreshing;
}

/** Runs `call` with a fresh token, retrying once after a forced refresh on 401. */
export async function withKitsuToken<T>(call: (token: string) => Promise<T>): Promise<T> {
	const token = await kitsuAccessToken();
	if (!token) {
		throw new KitsuApiError("Kitsu is not connected", 401);
	}
	try {
		return await call(token);
	} catch (error) {
		if (!(error instanceof KitsuApiError) || error.status !== 401) {
			throw error;
		}
		const refreshed = await kitsuAccessToken(true);
		if (!refreshed) {
			throw error;
		}
		return call(refreshed);
	}
}

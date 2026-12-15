import { type AccountRef, type AccountService, accountKey, credentialsStore } from "../stores";
import { markReauthRequired } from "./reauth";

type Tokens = { accessToken: string; refreshToken: string; expiresAt: number };
export type ServiceAuth = Tokens & { userId: number; username: string; avatarUrl: string; bannerUrl?: string };

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

/** Token store for a refresh-token service (MAL, Kitsu); reads the active account of `service`. */
export function createTokenStore(options: {
	service: AccountService;
	label: string;
	scoreFormat: string;
	refresh: (refreshToken: string) => Promise<Tokens>;
	ApiError: new (message: string, status: number) => Error & { status: number };
}) {
	const { service, label, ApiError } = options;
	// one refresh at a time: parallel callers sharing a refresh token could save a stale one
	let refreshing: Promise<string> | null = null;

	function read(): ServiceAuth | null {
		const active = credentialsStore.get("activeAccount");
		if (active?.service !== service) {
			return null;
		}
		const token = credentialsStore.get("tokens")?.[accountKey(active)];
		if (!token?.refreshToken) {
			return null;
		}
		return {
			accessToken: token.accessToken,
			expiresAt: token.expiresAt,
			refreshToken: token.refreshToken,
			userId: active.id,
			username: token.username ?? "",
			avatarUrl: token.avatarUrl ?? "",
			bannerUrl: token.bannerUrl ?? "",
		};
	}

	/** Saves tokens + profile; does not change which account is active. */
	function write(auth: ServiceAuth): AccountRef {
		const ref: AccountRef = { service, id: auth.userId };
		credentialsStore.set("tokens", {
			...credentialsStore.get("tokens"),
			[accountKey(ref)]: {
				accessToken: auth.accessToken,
				expiresAt: auth.expiresAt,
				refreshToken: auth.refreshToken,
				username: auth.username,
				avatarUrl: auth.avatarUrl,
				bannerUrl: auth.bannerUrl ?? "",
				scoreFormat: options.scoreFormat,
			},
		});
		return ref;
	}

	/** Valid access token, refreshing when close to expiry. */
	async function accessToken(force = false): Promise<string | null> {
		const auth = read();
		if (!auth) {
			return null;
		}
		if (!force && auth.expiresAt - REFRESH_MARGIN_MS > Date.now()) {
			return auth.accessToken;
		}
		refreshing ??= options
			.refresh(auth.refreshToken)
			.then((next) => {
				// a disconnect or account switch during the refresh must not bring these tokens back
				if (read()?.userId === auth.userId) {
					write({ ...auth, ...next });
				}
				return next.accessToken;
			})
			.catch((error: unknown) => {
				// invalid_grant: the refresh token is revoked or expired; drop it so the account shows as disconnected
				if (error instanceof ApiError && (error.status === 400 || error.status === 401)) {
					if (read()?.userId === auth.userId) {
						write({ ...auth, accessToken: "", refreshToken: "", expiresAt: 0 });
					}
					markReauthRequired(service);
					throw new ApiError(`${label} login expired, connect the account again`, 401);
				}
				throw error;
			})
			.finally(() => {
				refreshing = null;
			});
		return refreshing;
	}

	/** Runs `call` with a fresh token, retrying once after a forced refresh on 401. */
	async function withToken<T>(call: (token: string) => Promise<T>): Promise<T> {
		const token = await accessToken();
		if (!token) {
			throw new ApiError(`${label} is not connected`, 401);
		}
		try {
			return await call(token);
		} catch (error) {
			if (!(error instanceof ApiError) || error.status !== 401) {
				throw error;
			}
			const refreshed = await accessToken(true);
			if (!refreshed) {
				markReauthRequired(service);
				throw error;
			}
			try {
				return await call(refreshed);
			} catch (retryError) {
				if (retryError instanceof ApiError && retryError.status === 401) {
					markReauthRequired(service);
				}
				throw retryError;
			}
		}
	}

	return { read, write, withToken };
}

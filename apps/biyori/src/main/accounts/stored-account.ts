import type { AccountRef, AccountService, AccountToken } from "../stores";

/**
 * An account of `service` whose saved login still works, so switching to it needs no new login.
 * AniList tokens cannot be refreshed, so they must not have expired; MAL and Kitsu only need their refresh token (a dead one asks to sign in again on first use).
 * shortcut: with several saved accounts of one service it takes the first; add a picker if people keep more than one.
 */
export function storedAccount(service: AccountService, tokens: Record<string, AccountToken>, now: number): AccountRef | null {
	for (const [key, token] of Object.entries(tokens)) {
		const [owner, id] = key.split(":");
		const usable = service === "anilist" ? Boolean(token.accessToken) && token.expiresAt > now : Boolean(token.refreshToken);
		if (owner === service && usable && Number.isInteger(Number(id))) {
			return { service, id: Number(id) };
		}
	}
	return null;
}

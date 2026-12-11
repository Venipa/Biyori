import type { AccountService } from "../stores/credentials/store";
import { emitAuthEvent } from "./auth-events";

const flagged = new Set<AccountService>();

/** The service rejected our credentials: the user has to sign in again. Emits once per outage, not per failed request. */
export function markReauthRequired(service: AccountService): void {
	if (flagged.has(service)) {
		return;
	}
	flagged.add(service);
	emitAuthEvent({ phase: "expired", service });
}

/** Call after a successful login of `service`. */
export function clearReauth(service: AccountService): void {
	flagged.delete(service);
}

export function isReauthFlagged(service: AccountService): boolean {
	return flagged.has(service);
}

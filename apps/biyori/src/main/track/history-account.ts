import { eq, or } from "drizzle-orm";
import type { DatabaseClient } from "../db";
import { history } from "../db/schema";
import { accountKey, credentialsStore } from "../stores";

/** `<service>:<id>` of the active account, "" when signed out. */
export function historyAccount(): string {
	const active = credentialsStore.get("activeAccount");
	return active ? accountKey(active) : "";
}

/** History of the active account; unclaimed rows ("") stay visible until an account claims them. */
export function ownHistory() {
	return or(eq(history.account, historyAccount()), eq(history.account, ""));
}

/** Startup: rows from before accounts were tracked belong to whoever is signed in on this DB now. */
export function claimLegacyHistory(db: Pick<DatabaseClient, "update">): void {
	const account = historyAccount();
	if (account) {
		db.update(history).set({ account }).where(eq(history.account, "")).run();
	}
}

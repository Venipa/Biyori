import type { ServicePrefs } from "../../lib/service-prefs";
import { type AccountRef, accountKey, credentialsStore } from "../stores";

/** Saved on every profile read; keeps whether the user was already asked about these settings. */
export function saveServicePrefs(ref: AccountRef, prefs: ServicePrefs): void {
	const all = credentialsStore.get("servicePrefs") ?? {};
	const key = accountKey(ref);
	credentialsStore.set("servicePrefs", { ...all, [key]: { ...prefs, offered: all[key]?.offered ?? false } });
}

export function readServicePrefs(ref: AccountRef): (ServicePrefs & { offered: boolean }) | null {
	return credentialsStore.get("servicePrefs")?.[accountKey(ref)] ?? null;
}

/** The first-login offer was answered (applied, kept or closed): never ask again for this account. */
export function markPrefsOffered(ref: AccountRef): void {
	const current = readServicePrefs(ref);
	if (current) {
		credentialsStore.set("servicePrefs", { ...credentialsStore.get("servicePrefs"), [accountKey(ref)]: { ...current, offered: true } });
	}
}

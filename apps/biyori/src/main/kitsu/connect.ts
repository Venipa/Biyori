import { log } from "@biyori/logger";
import { emitAuthEvent } from "../accounts/auth-events";
import { saveServicePrefs } from "../accounts/service-prefs";
import { activateAccount } from "../accounts/switch";
import { credentialsStore } from "../stores";
import { requestAniListSync } from "../sync";
import { kitsuRequest } from "./client";
import { docList, KITSU_SELF_PATH, kitsuDocSchema, toKitsuUser } from "./map";
import { kitsuPasswordLogin } from "./oauth";
import { writeKitsuAuth } from "./store";

/** Signs in with the password grant; only the returned tokens are kept. */
export async function connectKitsu(username: string, password: string): Promise<{ username: string; relaunching: boolean }> {
	emitAuthEvent({ phase: "loading", service: "kitsu" });
	try {
		const tokens = await kitsuPasswordLogin(username, password);
		const self = docList(kitsuDocSchema.parse(await kitsuRequest({ path: KITSU_SELF_PATH, token: tokens.accessToken })))[0];
		if (!self) {
			throw new Error("Kitsu did not return the signed-in user");
		}
		const user = toKitsuUser(self);
		const previous = credentialsStore.get("activeAccount");
		const ref = writeKitsuAuth({ ...tokens, userId: user.id, username: user.name, avatarUrl: user.avatarUrl, bannerUrl: user.bannerUrl });
		saveServicePrefs(ref, user.prefs);
		emitAuthEvent({ phase: "success", service: "kitsu", username: user.name });
		const state = activateAccount(ref, previous);
		if (state === "active") {
			requestAniListSync();
		}
		return { username: user.name, relaunching: state === "relaunching" };
	} catch (error) {
		// no stored error: the dialog shows the thrown one, and it must not show up under other services
		const message = error instanceof Error ? error.message : String(error);
		log.warn("kitsu connect failed", message);
		emitAuthEvent({ phase: "error", service: "kitsu", message });
		throw error;
	}
}

import { t } from "@biyori/translations/i18n";
import type { AccountService } from "../stores";
import { activeService } from "./app-paths";

export function serviceName(service: AccountService = activeService()): string {
	return service === "myanimelist" ? t("anime.myAnimeList") : service === "kitsu" ? t("anime.kitsu") : t("anime.anilist");
}

/** Anime page on the service whose ids the open DB uses. */
export function serviceAnimeUrl(id: number, service: AccountService = activeService()): string {
	return service === "myanimelist" ? `https://myanimelist.net/anime/${id}` : service === "kitsu" ? `https://kitsu.app/anime/${id}` : `https://anilist.co/anime/${id}`;
}

import { credentialsStore } from "../stores";
import { anilistProvider } from "./anilist";
import { kitsuProvider } from "./kitsu";
import { myAnimeListProvider } from "./myanimelist";
import type { ListProvider } from "./types";

export type { EntryPatch, ListProvider } from "./types";

/** Provider for the active account; signed out browses AniList, matching the DB file choice. */
export function activeProvider(): ListProvider {
	switch (credentialsStore.get("activeAccount")?.service) {
		case "myanimelist":
			return myAnimeListProvider;
		case "kitsu":
			return kitsuProvider;
		default:
			return anilistProvider;
	}
}

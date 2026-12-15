import { saveServicePrefs } from "../accounts/service-prefs";
import { loadAnilistBook } from "../anilist/book";
import { AnilistApiError } from "../anilist/client";
import { toAnilistStatus, toFuzzyDateInput, toListEntryRow } from "../anilist/map";
import { readAnilistAuth, writeAnilistAuth } from "../anilist/store";
import {
	deleteMediaListEntry,
	ensureAnimeCached,
	fetchAniListSeasonItems,
	fetchViewer,
	saveMediaListEntry,
	searchAniListMedia,
	syncAniListChanges,
	syncAniListList,
	syncAniListLive,
	upsertMediaList,
} from "../anilist/sync";
import { loadAppSettings } from "../settings";
import type { ListProvider } from "./types";

function liveAuth() {
	const auth = readAnilistAuth();
	return auth && auth.expiresAt > Date.now() ? auth : null;
}

function requireAuth() {
	const auth = liveAuth();
	if (!auth) {
		throw new Error("AniList is not connected");
	}
	return auth;
}

export const anilistProvider: ListProvider = {
	service: "anilist",
	relationsColumn: 2,
	isConnected: () => liveAuth() != null,
	async refreshProfile(signal) {
		const auth = requireAuth();
		const viewer = await fetchViewer(auth.accessToken, signal);
		writeAnilistAuth({ ...auth, username: viewer.name, avatarUrl: viewer.avatarUrl ?? undefined, bannerUrl: viewer.bannerUrl ?? undefined, scoreFormat: viewer.scoreFormat });
		saveServicePrefs({ service: "anilist", id: viewer.id }, viewer.prefs);
	},
	importList(db, options) {
		const auth = requireAuth();
		return syncAniListList(db, { token: auth.accessToken, userId: auth.userId, signal: options.signal, onProgress: options.onProgress });
	},
	async importChanges(db, since, options) {
		const auth = requireAuth();
		const args = { token: auth.accessToken, userId: auth.userId, signal: options.signal, onProgress: options.onProgress };
		try {
			return await syncAniListChanges(db, { ...args, since });
		} catch (error) {
			// AniList answers 500 on the sorted list query for some very large lists; the chunked full import still works
			if (error instanceof AnilistApiError && error.status >= 500) {
				return syncAniListList(db, args);
			}
			throw error;
		}
	},
	async saveEntry(animeId, patch) {
		const saved = await saveMediaListEntry({
			token: requireAuth().accessToken,
			mediaId: animeId,
			status: toAnilistStatus(patch.status, patch.rewatching),
			progress: patch.progress,
			score: patch.score,
			repeat: patch.timesRewatched,
			notes: patch.notes,
			startedAt: toFuzzyDateInput(patch.dateStarted),
			completedAt: toFuzzyDateInput(patch.dateCompleted),
		});
		return toListEntryRow(animeId, saved);
	},
	async addEntry(db, animeId, status) {
		const saved = await saveMediaListEntry({ token: requireAuth().accessToken, mediaId: animeId, status: toAnilistStatus(status, false) });
		if (!(await upsertMediaList(db, saved, loadAppSettings().titleLanguage))) {
			throw new Error("Could not save the list entry locally");
		}
	},
	async deleteEntry(animeId, remoteEntryId) {
		const auth = requireAuth();
		await deleteMediaListEntry({ token: auth.accessToken, userId: auth.userId, mediaId: animeId, entryId: remoteEntryId });
	},
	ensureAnime(db, id, signal) {
		return ensureAnimeCached({ db, id, token: liveAuth()?.accessToken, titleLanguage: loadAppSettings().titleLanguage, signal });
	},
	search(query, page) {
		return searchAniListMedia({ token: liveAuth()?.accessToken, query, page, titleLanguage: loadAppSettings().titleLanguage });
	},
	bookById(db, id, signal) {
		return loadAnilistBook(db, id, loadAppSettings().titleLanguage, signal);
	},
	seasonItems(season, seasonYear, signal) {
		return fetchAniListSeasonItems({ token: liveAuth()?.accessToken, season, seasonYear, signal });
	},
	async refreshAiring(db, signal) {
		const auth = liveAuth();
		return auth ? syncAniListLive(db, { token: auth.accessToken, signal }) : 0;
	},
};

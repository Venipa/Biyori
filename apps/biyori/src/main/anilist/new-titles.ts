import { t } from "@biyori/translations/i18n";
import { eq } from "drizzle-orm";
import { pickTitle } from "../../lib/anime-titles";
import { activityCutoffIso, pushNotice } from "../activity";
import type { DatabaseClient } from "../db";
import { appSetting } from "../db/schema";
import { insertRelatedStubs } from "../providers/anime-rows";
import { loadAppSettings } from "../settings";
import { formatSeason, isAdultMedia, mapFormat, pickCoverUrl } from "./map";

const NOTIFICATIONS_QUERY = `query {
	Page(page: 1, perPage: 50) {
		notifications(type: RELATED_MEDIA_ADDITION, resetNotificationCount: false) {
			... on RelatedMediaAdditionNotification {
				id createdAt
				media { id type format season seasonYear isAdult genres title { romaji english native } coverImage { extraLarge large } }
			}
		}
	}
}`;

type NotificationsResponse = {
	Page: {
		notifications: Array<{
			id?: number;
			createdAt?: number;
			media?: {
				id: number;
				type: string | null;
				format: string | null;
				season: string | null;
				seasonYear: number | null;
				isAdult: boolean | null;
				genres: string[] | null;
				title: { romaji: string | null; english: string | null; native: string | null };
				coverImage: { extraLarge: string | null; large: string | null } | null;
			} | null;
		} | null> | null;
	};
};

const cursorKey = (account: string) => `anilistNewTitles.${account}`;

/** Titles AniList added that relate to the user's list, as quiet rows in the activity center. */
// shortcut: reads the newest 50 only, page on if someone gets more than 50 of these between two syncs
export async function importNewTitles(db: DatabaseClient, account: string, request: <T>(query: string) => Promise<T>): Promise<void> {
	const data = await request<NotificationsResponse>(NOTIFICATIONS_QUERY);
	const key = cursorKey(account);
	// newest notification handled
	const seenId = Number(db.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, key)).get()?.value ?? 0);
	const { showAdult, titleLanguage } = loadAppSettings();
	const cutoff = activityCutoffIso();
	const arrivedAt = new Date().toISOString();
	let newestId = seenId;
	const rows = data.Page.notifications ?? [];
	// a later notification for a title already handled must not bring back a dismissed row
	const handled = new Set(rows.flatMap((row) => (row?.id && row.id <= seenId && row.media ? [row.media.id] : [])));
	for (const row of rows) {
		if (!row?.id || !row.createdAt || row.id <= seenId) {
			continue;
		}
		newestId = Math.max(newestId, row.id);
		const media = row.media;
		const createdAt = new Date(row.createdAt * 1000).toISOString();
		if (media?.type !== "ANIME" || handled.has(media.id) || createdAt < cutoff || (!showAdult && isAdultMedia(media.isAdult, media.genres))) {
			continue;
		}
		const title = pickTitle(media.title, titleLanguage);
		const format = media.format ? mapFormat(media.format) : "";
		// the stub gives the row its cover and lets the title open
		insertRelatedStubs(db, [{ id: media.id, mediaType: "ANIME", relationType: "", title, coverUrl: pickCoverUrl(media), format, episodes: 0, chapters: null }]);
		pushNotice({
			// one row per title, also when several titles on the list relate to it
			id: `anilist-new-title:${media.id}`,
			source: "anilist-new-title",
			title,
			body: [t("main.newTitle.added"), format, formatSeason(media.season, media.seasonYear)].filter(Boolean).join(" · "),
			createdAt,
			target: { action: "openTitle", animeId: media.id, arrivedAt },
		});
	}
	if (newestId > seenId) {
		const value = String(newestId);
		db.insert(appSetting).values({ key, value }).onConflictDoUpdate({ target: appSetting.key, set: { value } }).run();
	}
}

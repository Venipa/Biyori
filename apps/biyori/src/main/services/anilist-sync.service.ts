import { recommendationVotes } from "../anilist/recommendation-votes";
import { initAniListSync } from "../sync";
import { getDb } from "./database.service";
import { Service } from "./service";

export default class AniListSyncService extends Service {
	readonly name = "anilist-sync";
	readonly order = 30;

	afterInit(): void {
		initAniListSync(getDb());
		// votes AniList had no room for before the app closed
		void recommendationVotes.flush(getDb());
	}
}

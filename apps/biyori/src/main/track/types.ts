import type { StoredAnimeTitles } from "../../lib/anime-titles";
import type { PlaybackSection } from "../../lib/playback-sections";
import type { DefaultService } from "../../lib/schemas/app-settings";
import type { Anime, ListEntry } from "../db/types";

export type NowPlayingMedia = {
	player: string;
	windowId: string;
	title: string | null;
	filePath: string | null;
	url: string | null;
	foreground: boolean;
};

export type ParsedPlayback = {
	title: string;
	rawTitle: string;
	season: number | null;
	year: number | null;
	episode: number | null;
	/** low end of a multi-episode file ("01-02"); null when single or unknown */
	episodeLow: number | null;
	/** opening/ending/preview: matched for now playing but never written as progress */
	extra: boolean;
	group: string | null;
	filePath: string | null;
};

export type MatchedAnime = Pick<
	Anime,
	"id" | "title" | "type" | "coverUrl" | "bannerUrl" | "episodes" | "folder" | "fansub" | "lastAiredEpisode" | "airingStatus" | "season" | "averageScore" | "synopsis"
> &
	Pick<ListEntry, "episodesWatched" | "status" | "score" | "notes" | "timesRewatched" | "dateStarted" | "dateCompleted"> & {
		titles: StoredAnimeTitles;
		rewatching: boolean;
		private: boolean;
		genres: string[];
		producers: string[];
	};

export type SimilarTitle = {
	id: number;
	title: string;
	coverUrl: string;
	type: string;
	score: number;
};

/** An anime the playing file belongs to that is not on the list. */
export type OffListTitle = {
	id: number;
	title: string;
	coverUrl: string;
	type: string;
};

export type PendingConfirm = {
	animeId: number;
	title: string;
	episode: number;
};

export type NowPlayingUser = {
	name: string;
	provider: DefaultService;
};

export type NowPlayingSnapshot = {
	media: NowPlayingMedia | null;
	parsed: ParsedPlayback | null;
	match: MatchedAnime | null;
	unrecognized: boolean;
	/** set with `unrecognized` when the title is known but not on the list; playback never writes it */
	offList: OffListTitle | null;
	similar: SimilarTitle[];
	delayRemainingSeconds: number;
	/** position from a connected player; targetPercent is set while the percent rule waits on it; sections: found opening and ending */
	playback: { position: number; duration: number; paused: boolean; targetPercent: number | null; sections: PlaybackSection[] } | null;
	pendingConfirm: PendingConfirm | null;
	/** the update is due but held until the player closes (waitUntilPlayerExits) */
	waitingForExit: boolean;
	startedAt: number | null;
	progressRevision: number;
	user: NowPlayingUser;
};

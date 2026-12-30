import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

type AnimeType = string;
/**
 * Catalog row, filled by the active list provider. Each service has its own DB file,
 * so PK is that service's media id. Fields a provider lacks stay null / empty.
 */
export const anime = sqliteTable("anime", {
	id: integer("id").primaryKey(),
	title: text("title").notNull(),
	titles: text("titles").notNull().default("{}"),
	userSynonyms: text("user_synonyms").notNull().default(""),
	type: text("type").notNull().$type<AnimeType>(),
	episodes: integer("episodes").notNull(),
	durationMinutes: integer("duration_minutes").notNull().default(0),
	/** 0-100 regardless of provider */
	averageScore: integer("average_score").notNull(),
	popularity: integer("popularity").notNull().default(0),
	isAdult: integer("is_adult").notNull().default(0),
	/** country of origin (JP, CN, KR, TW); null until AniList sent it, and in the MAL and Kitsu DBs */
	country: text("country"),
	ratedRank: integer("rated_rank"),
	popularRank: integer("popular_rank"),
	season: text("season").notNull(),
	airingStatus: text("airing_status").notNull(),
	genres: text("genres").notNull().default("[]"),
	tags: text("tags").notNull().default("[]"),
	producers: text("producers").notNull().default("[]"),
	synopsis: text("synopsis").notNull().default(""),
	folder: text("folder").notNull().default(""),
	fansub: text("fansub").notNull().default(""),
	lastAiredEpisode: integer("last_aired_episode").notNull().default(0),
	nextAiringAt: text("next_airing_at"),
	/** weekly slot text when the provider has no exact airing time (MAL) */
	broadcast: text("broadcast"),
	startDate: text("start_date"),
	endDate: text("end_date"),
	coverUrl: text("cover_url").notNull().default(""),
	bannerUrl: text("banner_url").notNull().default(""),
	staleAt: text("stale_at"),
	related: text("related").notNull().default("[]"),
	/** MyAnimeList id as AniList or Kitsu knows it; null when they have none, and in the MAL DB */
	malId: integer("mal_id"),
	/** AniList id as Kitsu knows it; null in the AniList and MAL DBs */
	anilistId: integer("anilist_id"),
});

export const listEntry = sqliteTable("list_entry", {
	animeId: integer("anime_id")
		.primaryKey()
		.references(() => anime.id),
	status: text("status").notNull(),
	episodesWatched: integer("episodes_watched").notNull(),
	score: integer("score"),
	started: text("started"),
	completed: text("completed"),
	lastUpdated: text("last_updated").notNull(),
	timesRewatched: integer("times_rewatched").notNull().default(0),
	rewatching: integer("rewatching").notNull().default(0),
	notes: text("notes").notNull().default(""),
	dateStarted: text("date_started"),
	dateCompleted: text("date_completed"),
	/** provider-side list entry id when it has one (AniList) */
	remoteEntryId: integer("remote_entry_id"),
	/** AniList "private" entry: never shared (Discord, webhook) */
	private: integer("private").notNull().default(0),
});

export const history = sqliteTable(
	"history",
	{
		id: text("id").primaryKey(),
		animeId: integer("anime_id").notNull().default(0),
		title: text("title").notNull(),
		episode: integer("episode").notNull(),
		lastModified: text("last_modified").notNull(),
		kind: text("kind").notNull(),
		advanced: integer("advanced").notNull().default(0),
		/** JSON `HistoryChanges`: what this update changed; "{}" for rows written before it existed */
		changes: text("changes").notNull().default("{}"),
		/** `<service>:<id>` that recorded it (one DB per service, not per account); "" = before accounts were tracked, claimed at startup */
		account: text("account").notNull().default(""),
	},
	// the import's repeat and finale passes look rows up by show and episode
	(table) => [index("history_anime_episode_idx").on(table.animeId, table.episode)],
);

export const appSetting = sqliteTable("app_setting", {
	key: text("key").primaryKey(),
	value: text("value").notNull(),
});

export const episodeFile = sqliteTable(
	"episode_file",
	{
		id: text("id").primaryKey(),
		animeId: integer("anime_id")
			.notNull()
			.references(() => anime.id),
		episode: integer("episode").notNull(),
		// one row per episode: a double-episode file ("01-02") has a row for each, same path
		path: text("path").notNull(),
		size: integer("size").notNull(),
		/** release group and resolution parsed at scan time ("" when the name has none) */
		releaseGroup: text("release_group").notNull().default(""),
		resolution: text("resolution").notNull().default(""),
		createdAt: text("created_at").notNull(),
	},
	(table) => [index("episode_file_anime_episode_idx").on(table.animeId, table.episode), uniqueIndex("episode_file_path_episode_idx").on(table.path, table.episode)],
);

export const syncQueue = sqliteTable("sync_queue", {
	animeId: integer("anime_id")
		.primaryKey()
		.references(() => anime.id),
	mode: text("mode").notNull(),
	payload: text("payload").notNull(),
	createdAt: text("created_at").notNull(),
});

export const torrentArchive = sqliteTable("torrent_archive", {
	guid: text("guid").primaryKey(),
	title: text("title").notNull(),
	link: text("link").notNull(),
	matched: integer("matched").notNull().default(0),
	seenAt: text("seen_at").notNull(),
});

export const relationsCache = sqliteTable("relations_cache", {
	id: text("id").primaryKey(),
	body: text("body").notNull(),
	fetchedAt: text("fetched_at").notNull(),
});

export const mediaCache = sqliteTable("media_cache", {
	id: text("id").primaryKey(),
	kind: text("kind").notNull(),
	animeId: integer("anime_id").notNull(),
	sourceUrl: text("source_url").notNull(),
	mime: text("mime").notNull(),
	fileName: text("file_name").notNull(),
	fetchedAt: text("fetched_at").notNull(),
});

export const activity = sqliteTable("activity", {
	id: text("id").primaryKey(),
	kind: text("kind").notNull(),
	source: text("source").notNull(),
	title: text("title").notNull(),
	body: text("body").notNull().default(""),
	status: text("status").notNull(),
	createdAt: text("created_at").notNull(),
	/** JSON ActivityTarget: what the row points at and its main action; null for plain text rows */
	target: text("target"),
});

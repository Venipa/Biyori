export type Candidate = {
	id: number;
	names: string[];
	episodes: number;
	folder?: string;
};

export type ParseInput = {
	input: string;
	path?: boolean;
	ignored?: string[];
};

export type ParseTogetherInput = {
	inputs: string[];
	ignored?: string[];
};

export type ParseResult = {
	title: string;
	rawTitle: string;
	season: number | null;
	year: number | null;
	episode: number | null;
	episodeLow: number | null;
	episodeHigh: number | null;
	group: string | null;
	videoResolution: string;
	videoTerm: string;
	releaseVersion: number;
	fileExtension: string;
	/** opening/ending/preview, not a list episode */
	extra: boolean;
};

export type ScanHit = {
	path: string;
	animeId: number;
	episode: number;
	size: number;
	/** Release group from the file name; empty when there is none. */
	group: string;
	/** Video resolution from the file name (e.g. "1080p"); empty when there is none. */
	resolution: string;
};

export type ScanInput = {
	roots: string[];
	threshold: number;
	/** Omit to use the set from `setCandidates`. */
	candidates?: Candidate[];
	relations?: RelationRule[];
};

export type RelationRule = {
	fromId: number;
	fromStart: number;
	fromEnd?: number;
	toId: number;
	toStart: number;
};

export type ScanResult = {
	files: number;
	scannedRoots: string[];
	hits: ScanHit[];
	/** Numbered episodes that matched no candidate, with `animeId` 0. */
	unmatched: ScanHit[];
};

export type ScanProgress = {
	phase: "walk" | "match" | "done" | string;
	/** Walk: files found. Match: files examined so far. */
	files: number;
	hits: number;
	/** Match denominator. `0` during the walk. */
	total: number;
};

export type FindEpisodeInput = {
	folder: string;
	episode: number;
	threshold: number;
	animeId?: number;
	candidates?: Candidate[];
	relations?: RelationRule[];
};

export type NowPlayingInput = {
	processNames: string[];
	browserNames?: string[];
	titleNeedles?: string[];
	urlPatterns?: string[];
	preferredWindowId?: string;
};

export type NowPlaying = {
	player: string;
	windowId: string;
	title: string | null;
	filePath: string | null;
	url: string | null;
	foreground: boolean;
	browser?: boolean;
};

export type MatchInput = {
	title: string;
	season?: number | null;
	year?: number | null;
	episode?: number | null;
	path?: string | null;
	/** Omit to use the set from `setCandidates`. */
	candidates?: Candidate[];
	relations?: RelationRule[];
};

export type MatchHit = {
	animeId: number;
	episode: number;
};

export type RecognizeInput = {
	titles: string[];
	ignored?: string[];
	/** Omit to use the set from `setCandidates`. */
	candidates?: Candidate[];
	relations?: RelationRule[];
};

export type SetCandidatesInput = {
	candidates: Candidate[];
	relations?: RelationRule[];
};

export type RankInput = {
	title: string;
	season?: number | null;
	year?: number | null;
	/** Only these candidates take part; omit for the whole store. */
	ids?: number[];
};

export type SearchInput = {
	query: string;
	/** Default 10. */
	limit?: number;
	ids?: number[];
};

export type ScoredHit = {
	id: number;
	score: number;
};

export type RecognizeHit = {
	parsed: ParseResult | null;
	animeId: number | null;
	episode: number | null;
};

export type LibraryWatchEvent = {
	kind: "change" | "polling" | "unwatched";
	root: string;
	/** Absolute paths; empty for `polling` and `unwatched`. */
	paths: string[];
	/** Why native watching was replaced by polling. */
	reason?: string | null;
};

export type LibraryWatchHandle = {
	close(): void;
};

/** seconds into the episode */
export type SkipSection = { start: number; end: number };
export type SkipSections = { opening?: SkipSection | null; ending?: SkipSection | null };

export declare class Hana {
	parse(input: ParseInput): Promise<ParseResult | null>;
	parseTogether(input: ParseTogetherInput): Promise<(ParseResult | null)[]>;
	/** Replaces the process-wide candidate set used when `candidates` is omitted; resolves to the new generation number. */
	setCandidates(input: SetCandidatesInput): Promise<number>;
	/** Similar titles for a parsed file title, best first, from the stored candidates. */
	rank(input: RankInput): Promise<ScoredHit[]>;
	/** Typed-query search over the stored candidates, best first. */
	search(input: SearchInput): Promise<ScoredHit[]>;
	scan(input: ScanInput, onProgress?: (progress: ScanProgress) => void): Promise<ScanResult>;
	findEpisode(input: FindEpisodeInput): Promise<string | null>;
	nowPlaying(input: NowPlayingInput): Promise<NowPlaying | null>;
	match(input: MatchInput): Promise<MatchHit | null>;
	recognize(input: RecognizeInput): Promise<RecognizeHit[]>;
	/** Sound of an episode's first and last minutes (some 40 KB), to store and compare; null when it is no MKV with AAC sound. Reads for seconds. */
	episodeSound(path: string): Promise<Buffer | null>;
	/** Opening and ending of an episode; `others` are of the same show, nearest first. */
	findSections(episode: Buffer, others: Buffer[]): Promise<SkipSections>;
	watch(roots: string[], pollIntervalMs: number, onEvent: (event: LibraryWatchEvent) => void): LibraryWatchHandle;
}

export declare const hana: Hana;
export declare const version: string;
export declare function playerMarkers(): string[];
export declare function requestScreenCapture(): boolean;
export type ScrollGestureEvent = {
	/** began: fingers start scrolling; ended: they lifted; cancelled: touched and left without scrolling */
	phase: "began" | "ended" | "cancelled";
	/** natural scrolling (content follows the fingers) */
	natural: boolean;
	/** System Settings > Trackpad > Swipe between pages */
	swipeEnabled: boolean;
};
export declare function watchScrollGestures(onPhase: (event: ScrollGestureEvent) => void): { close(): void };

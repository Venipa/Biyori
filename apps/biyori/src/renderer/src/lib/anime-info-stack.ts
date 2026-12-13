export type AnimeInfoFrame = {
	id: number;
	infoTab: "main" | "episodes" | "list" | undefined;
	title?: string;
	coverUrl?: string;
	season?: string;
	viaRelation?: string;
	/** a manga or novel: read-only book page instead of the anime page */
	mediaType?: "MANGA";
};

/** What a history entry remembers of the title page, so back/forward bring back the title and its trail. */
export type SavedAnimeInfo = {
	stack: AnimeInfoFrame[];
	current: AnimeInfoFrame;
	/** history index of the entry before the page opened; null when it opened from a URL */
	base: number | null;
};

/** The saved title page of a history entry, when it belongs to the URL's title. */
export function savedAnimeInfo(state: unknown, urlId: number | undefined): SavedAnimeInfo | null {
	const saved = (state as { animeInfo?: SavedAnimeInfo } | null | undefined)?.animeInfo;
	if (!saved || urlId == null || saved.current?.id !== urlId || !Array.isArray(saved.stack)) {
		return null;
	}
	return saved;
}

export function replaceAnimeInfoFrame(next: AnimeInfoFrame): { stack: AnimeInfoFrame[]; current: AnimeInfoFrame } {
	return { stack: [], current: next };
}

export function pushAnimeInfoFrame(
	stack: AnimeInfoFrame[],
	current: AnimeInfoFrame | undefined,
	next: AnimeInfoFrame,
	from?: Pick<AnimeInfoFrame, "title" | "coverUrl" | "season">,
): { stack: AnimeInfoFrame[]; current: AnimeInfoFrame } {
	if (!current || current.id === next.id) {
		return { stack, current: current?.id === next.id ? next : (current ?? next) };
	}
	return {
		stack: [
			...stack,
			{
				...current,
				title: from?.title ?? current.title,
				coverUrl: from?.coverUrl ?? current.coverUrl,
				season: from?.season ?? current.season,
				viaRelation: next.viaRelation ?? current.viaRelation,
			},
		],
		current: next,
	};
}

export function jumpAnimeInfoFrame(stack: AnimeInfoFrame[], index: number): { stack: AnimeInfoFrame[]; current: AnimeInfoFrame | undefined } {
	const frame = stack[index];
	if (!frame) {
		return { stack, current: undefined };
	}
	return { stack: stack.slice(0, index), current: frame };
}

export function visibleAnimeInfoSheets(history: AnimeInfoFrame[], current: AnimeInfoFrame | undefined): AnimeInfoFrame[] {
	if (!current) {
		return [];
	}
	return [...history, current].slice(-3);
}

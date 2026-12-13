const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Last aired episode for services that do not send it (Kitsu, MAL).
 * Finished: every episode. Airing: weekly from the start date, up to the next release when known.
 * shortcut: assumes one episode a week from startDate; breaks for double drops, breaks and recaps. Use real air dates if a service ever sends them.
 */
export function estimateLastAired(input: {
	airingStatus: string;
	episodes: number;
	startDate: string | null | undefined;
	nextAiringAt: string | null | undefined;
	now: number;
}): number {
	if (input.airingStatus === "Finished airing") {
		return Math.max(0, input.episodes);
	}
	if (input.airingStatus !== "Currently airing" || !input.startDate) {
		return 0;
	}
	const start = Date.parse(input.startDate);
	const next = input.nextAiringAt ? Date.parse(input.nextAiringAt) : Number.NaN;
	if (Number.isNaN(start)) {
		return 0;
	}
	// next release known: episodes between the start and it; otherwise every week since the start, the first on day one
	const aired = Number.isNaN(next) ? (input.now >= start ? Math.floor((input.now - start) / WEEK_MS) + 1 : 0) : Math.round((next - start) / WEEK_MS);
	return Math.max(0, input.episodes > 0 ? Math.min(aired, input.episodes) : aired);
}

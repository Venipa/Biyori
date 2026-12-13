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

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const JST_MS = 9 * 60 * 60 * 1000;

/** Next airing from MAL's weekly slot ("Saturday 23:00 JST", or just "Saturday" = midnight JST); null when unparseable. */
export function nextBroadcastAt(broadcast: string | null | undefined, now: number): string | null {
	const match = broadcast ? /^(\w+)(?: (\d{1,2}):(\d{2}))?(?: JST)?$/.exec(broadcast.trim()) : null;
	const day = match ? DAYS.indexOf(match[1].toLowerCase()) : -1;
	if (!match || day < 0) {
		return null;
	}
	const minutes = Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
	// work in JST wall-clock time, shifted into a UTC Date
	const jstNow = new Date(now + JST_MS);
	const slot = new Date(Date.UTC(jstNow.getUTCFullYear(), jstNow.getUTCMonth(), jstNow.getUTCDate()) + minutes * 60_000);
	slot.setUTCDate(slot.getUTCDate() + ((day - jstNow.getUTCDay() + 7) % 7));
	if (slot.getTime() <= jstNow.getTime()) {
		slot.setUTCDate(slot.getUTCDate() + 7);
	}
	return new Date(slot.getTime() - JST_MS).toISOString();
}

/** What the now-playing snapshot puts on Discord. */
export type PresenceSource = {
	title: string;
	episode: number | null;
	startedAt: number | null;
	userName: string | null;
	isPrivate: boolean;
	/** seconds, from a connected player */
	playback: { position: number; duration: number; paused: boolean } | null;
};
export type PresenceOptions = { showElapsedTime: boolean; discordShowButton: boolean; discordShowAccount: boolean; discordStatusName: "title" | "app" };
type PresenceTimes = { start?: number; end?: number };
/** name replaces the app name in "Watching <name>"; without it Discord shows the app name. */
export type PresenceParts = PresenceTimes & { name?: string; details: string; state: string; smallText?: string; button: boolean };

/** Start and end make Discord draw a time bar. It keeps running on its own, so a paused player sends no times. */
function presenceTimes(source: PresenceSource, now: number): PresenceTimes {
	if (source.playback) {
		if (source.playback.paused) {
			return {};
		}
		const start = Math.round(now - source.playback.position * 1000);
		return { start, end: start + Math.round(source.playback.duration * 1000) };
	}
	return source.startedAt ? { start: source.startedAt } : {};
}

/** Shared by the Discord client and the settings preview, so the preview can't drift from what is sent; null: nothing is shown. */
export function presenceParts(
	source: PresenceSource,
	options: PresenceOptions,
	labels: { episode: (episode: number) => string; watching: string },
	now: number,
): PresenceParts | null {
	if (source.isPrivate) {
		return null;
	}
	const episode = source.episode ? labels.episode(source.episode) : labels.watching;
	return {
		...(options.discordStatusName === "title" ? { name: source.title } : {}),
		details: source.title,
		state: episode,
		...(options.showElapsedTime ? presenceTimes(source, now) : {}),
		smallText: options.discordShowAccount && source.userName ? source.userName : undefined,
		button: options.discordShowButton,
	};
}

/** Positions are whole seconds, so the start wobbles by about one: keep the sent times until a seek moves them, or every tick would use up Discord's 5 updates per 20 s. */
export function steadyTimes(last: PresenceTimes, next: PresenceTimes): PresenceTimes {
	const sameBar = last.start != null && last.end != null && next.start != null && next.end != null && last.end - last.start === next.end - next.start;
	return sameBar && Math.abs((next.start ?? 0) - (last.start ?? 0)) < 3000 ? last : next;
}

/** Settings card status from the saved setting and the client: the client only connects once an episode plays, so "waiting" covers both "not tried yet" and "Discord closed". */
export function discordStatus(presenceOn: boolean, connected: boolean): "off" | "connected" | "waiting" {
	if (!presenceOn) {
		return "off";
	}
	return connected ? "connected" : "waiting";
}

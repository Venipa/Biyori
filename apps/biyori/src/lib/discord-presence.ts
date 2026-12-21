/** What the now-playing snapshot puts on Discord. */
export type PresenceSource = { title: string; episode: number | null; startedAt: number | null; userName: string | null; isPrivate: boolean };
export type PresenceOptions = { showElapsedTime: boolean; discordShowButton: boolean; discordShowAccount: boolean };
export type PresenceParts = { details: string; state: string; start?: number; smallText?: string; button: boolean };

/** Shared by the Discord client and the settings preview, so the preview can't drift from what is sent; null: nothing is shown. */
export function presenceParts(source: PresenceSource, options: PresenceOptions, labels: { episode: (episode: number) => string; watching: string }): PresenceParts | null {
	if (source.isPrivate) {
		return null;
	}
	return {
		details: source.title,
		state: source.episode ? labels.episode(source.episode) : labels.watching,
		start: options.showElapsedTime && source.startedAt ? source.startedAt : undefined,
		smallText: options.discordShowAccount && source.userName ? source.userName : undefined,
		button: options.discordShowButton,
	};
}

/** Settings card status from the saved setting and the client: the client only connects once an episode plays, so "waiting" covers both "not tried yet" and "Discord closed". */
export function discordStatus(presenceOn: boolean, connected: boolean): "off" | "connected" | "waiting" {
	if (!presenceOn) {
		return "off";
	}
	return connected ? "connected" : "waiting";
}

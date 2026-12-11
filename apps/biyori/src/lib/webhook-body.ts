import type { DefaultService } from "./schemas/app-settings";

export type WebhookService = DefaultService;
export type WebhookEvent = "playing" | "stopped" | "updated";

export type WebhookAnime = { id: number; title: string; episodes: number; coverUrl: string };
export type WebhookEntry = { status: string; progress: number; rewatching: boolean; score: number | null };

function animeUrl(service: WebhookService, id: number): string {
	switch (service) {
		case "myanimelist":
			return `https://myanimelist.net/anime/${id}`;
		case "kitsu":
			return `https://kitsu.app/anime/${id}`;
		default:
			return `https://anilist.co/anime/${id}`;
	}
}

export function webhookBody(input: { event: WebhookEvent; service: WebhookService; anime: WebhookAnime; entry?: WebhookEntry; episode?: number | null; now?: Date }) {
	const { anime, entry } = input;
	return {
		version: 1,
		event: input.event,
		timestamp: (input.now ?? new Date()).toISOString(),
		service: input.service,
		anime: {
			id: anime.id,
			title: anime.title,
			url: animeUrl(input.service, anime.id),
			...(anime.episodes > 0 ? { episodes: anime.episodes } : {}),
			...(anime.coverUrl ? { image: anime.coverUrl } : {}),
		},
		...(entry
			? {
					entry: {
						status: entry.status,
						progress: entry.progress,
						rewatching: entry.rewatching,
						...(entry.score != null ? { score: entry.score } : {}),
					},
				}
			: {}),
		...(input.episode != null ? { episode: { number: input.episode } } : {}),
	};
}

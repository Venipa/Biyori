import { expect, test } from "bun:test";
import { webhookBody } from "../../lib/webhook-body";

test("webhookBody builds the versioned payload and drops empty optionals", () => {
	const now = new Date("2026-12-10T12:00:00.000Z");
	expect(
		webhookBody({
			event: "playing",
			service: "anilist",
			anime: { id: 130003, title: "Bocchi the Rock!", episodes: 12, coverUrl: "https://img/cover.jpg" },
			entry: { status: "Currently watching", progress: 3, rewatching: false, score: null },
			episode: 4,
			now,
		}),
	).toEqual({
		version: 1,
		event: "playing",
		timestamp: "2026-12-10T12:00:00.000Z",
		service: "anilist",
		anime: { id: 130003, title: "Bocchi the Rock!", url: "https://anilist.co/anime/130003", episodes: 12, image: "https://img/cover.jpg" },
		entry: { status: "Currently watching", progress: 3, rewatching: false },
		episode: { number: 4 },
	});
	expect(webhookBody({ event: "stopped", service: "myanimelist", anime: { id: 47917, title: "Bocchi", episodes: 0, coverUrl: "" }, now })).toEqual({
		version: 1,
		event: "stopped",
		timestamp: "2026-12-10T12:00:00.000Z",
		service: "myanimelist",
		anime: { id: 47917, title: "Bocchi", url: "https://myanimelist.net/anime/47917" },
	});
});

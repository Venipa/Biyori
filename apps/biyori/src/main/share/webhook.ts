import { logger } from "@biyori/logger";
import type { AppSettings } from "../../lib/schemas/app-settings";
import { type WebhookAnime, type WebhookEntry, type WebhookService, webhookBody } from "../../lib/webhook-body";
import { trackedFetch } from "../http-stats";
import { loadAppSettings } from "../settings";
import type { NowPlayingSnapshot } from "../track/types";

const PLAYING_DEBOUNCE_MS = 2000;

async function post(url: string, body: ReturnType<typeof webhookBody>): Promise<void> {
	try {
		const response = await trackedFetch(url, {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(10_000),
		});
		if (!response.ok) {
			logger.warn("webhook rejected", { event: body.event, status: response.status });
		}
	} catch (error) {
		logger.warn("webhook failed", { event: body.event, error });
	}
}

function serviceOf(snapshot: NowPlayingSnapshot): WebhookService {
	return snapshot.user.provider === "myanimelist" ? "myanimelist" : "anilist";
}

// what the receiver last heard was playing; stopped goes to the same URL even if the setting changed since
let sent: { key: string; url: string; service: WebhookService; anime: WebhookAnime } | null = null;
let latest: NowPlayingSnapshot | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function playingKey(snapshot: NowPlayingSnapshot | null): string {
	const match = snapshot?.match;
	if (!match || match.private || !loadAppSettings().webhookUrl) {
		return "";
	}
	return `${match.id}|${snapshot.parsed?.episode ?? ""}`;
}

function settle(): void {
	timer = null;
	const url = loadAppSettings().webhookUrl;
	const key = playingKey(latest);
	if (key === (sent?.key ?? "")) {
		return;
	}
	if (sent && !key) {
		void post(sent.url, webhookBody({ event: "stopped", service: sent.service, anime: sent.anime }));
		sent = null;
		return;
	}
	const snapshot = latest;
	const match = snapshot?.match;
	if (!snapshot || !match) {
		return;
	}
	const service = serviceOf(snapshot);
	sent = { key, url, service, anime: match };
	void post(
		url,
		webhookBody({
			event: "playing",
			service,
			anime: match,
			entry: { status: match.status, progress: match.episodesWatched, rewatching: match.rewatching, score: match.score },
			episode: snapshot.parsed?.episode,
		}),
	);
}

/** Debounced: a key flapping within the window (rematch, redirect) sends once. */
export function setNowPlayingForWebhook(snapshot: NowPlayingSnapshot): void {
	latest = snapshot;
	if (playingKey(snapshot) === (sent?.key ?? "") && !timer) {
		return;
	}
	if (timer) {
		clearTimeout(timer);
	}
	timer = setTimeout(settle, PLAYING_DEBOUNCE_MS);
}

/** Turning the webhook off (or pointing it elsewhere) while playing tells the old receiver playback stopped. */
export function webhookSettingsChanged(settings: AppSettings): void {
	if (sent && settings.webhookUrl !== sent.url) {
		void post(sent.url, webhookBody({ event: "stopped", service: sent.service, anime: sent.anime }));
		sent = null;
		if (latest) {
			setNowPlayingForWebhook(latest);
		}
	}
}

export function sendWebhookUpdate(input: { service: WebhookService; anime: WebhookAnime; entry: WebhookEntry; private: boolean }): void {
	const url = loadAppSettings().webhookUrl;
	if (!url || input.private) {
		return;
	}
	void post(url, webhookBody({ event: "updated", service: input.service, anime: input.anime, entry: input.entry }));
}

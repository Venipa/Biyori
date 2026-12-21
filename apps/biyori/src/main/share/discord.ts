import { t } from "@biyori/translations/i18n";
import { discordStatus, presenceParts, steadyTimes } from "../../lib/discord-presence";
import type { AppSettings, DefaultService } from "../../lib/schemas/app-settings";
import DiscordClient from "../lib/discord-rpc";
import { type DiscordActivity, DiscordActivityStatusDisplayType, DiscordActivityType } from "../lib/discord-rpc/discord-rpc";
import { serviceAnimeUrl, serviceName } from "../lib/service-label";
import type { NowPlayingSnapshot } from "../track/types";

const CONNECT_RETRY_MS = 5_000;
const MAX_RETRY_MS = 5 * 60_000;
const COVER_PROXY_ORIGIN = "https://corx.venipa.workers.dev";
const DISCORD_CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID;
if (!DISCORD_CLIENT_ID) {
	throw new Error("VITE_DISCORD_CLIENT_ID is not set");
}

function proxiedCoverImage(coverUrl: string): string | undefined {
	if (!coverUrl) {
		return undefined;
	}
	return `${COVER_PROXY_ORIGIN}/?url=${encodeURIComponent(coverUrl)}`;
}

function providerSmallImage(provider: DefaultService): string {
	return `${provider}_logo`;
}

let client: DiscordClient | null = null;
let wantConnected = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let connectPromise: Promise<boolean> | null = null;
let lastClientId = "";
let lastAttempt = 0;
let lastTimes: ReturnType<typeof steadyTimes> = {};

function clientIdFrom(settings: AppSettings): string {
	return settings.discordApplicationId.trim() || DISCORD_CLIENT_ID || "";
}

/** 5 s, doubling up to 5 min while Discord stays closed; a successful connect starts over. */
function retryDelayMs(): number {
	return Math.min(CONNECT_RETRY_MS * 2 ** Math.min(Math.max(retries - 1, 0), 6), MAX_RETRY_MS);
}

function clearRetry(): void {
	if (retryTimer) {
		clearTimeout(retryTimer);
		retryTimer = null;
	}
}

function destroyClient(): void {
	if (client) {
		client.removeAllListeners();
		client.destroy();
		client = null;
	}
}

function scheduleReconnect(settings: AppSettings): void {
	if (!wantConnected || !settings.updateRichPresence) {
		return;
	}
	if (retryTimer || connectPromise) {
		return;
	}
	retryTimer = setTimeout(() => {
		retryTimer = null;
		void ensureConnected(settings);
	}, retryDelayMs());
}

async function ensureConnected(settings: AppSettings): Promise<boolean> {
	const clientId = clientIdFrom(settings);
	if (!wantConnected || !settings.updateRichPresence || !clientId) {
		return false;
	}
	if (client?.isConnected && lastClientId === clientId) {
		return true;
	}
	if (connectPromise) {
		return connectPromise;
	}
	if (lastClientId !== clientId) {
		// another app id is a fresh start
		retries = 0;
	}
	// snapshots arrive ~1/s: don't build a new client while a retry is pending or the last try was recent
	else if (retryTimer || Date.now() - lastAttempt < retryDelayMs()) {
		return false;
	}
	lastAttempt = Date.now();
	connectPromise = (async () => {
		retries += 1;
		destroyClient();
		const next = new DiscordClient(clientId);
		lastClientId = clientId;
		next.on("close", () => {
			scheduleReconnect(settings);
		});
		next.on("error", () => {
			scheduleReconnect(settings);
		});
		client = next;
		try {
			await next.connect();
			retries = 0;
			return true;
		} catch {
			scheduleReconnect(settings);
			return false;
		}
	})().finally(() => {
		connectPromise = null;
	});
	return connectPromise;
}

export function discordConnectionState(settings: Pick<AppSettings, "updateRichPresence">): ReturnType<typeof discordStatus> {
	return discordStatus(settings.updateRichPresence, client?.isConnected === true);
}

export function syncDiscordPresence(snapshot: NowPlayingSnapshot | null, settings: AppSettings): void {
	const clientId = clientIdFrom(settings);
	wantConnected = settings.updateRichPresence && Boolean(clientId);
	if (!wantConnected) {
		clearRetry();
		client?.clearActivity();
		destroyClient();
		return;
	}
	void ensureConnected(settings).then((ok) => {
		if (!ok || !client?.isConnected) {
			return;
		}
		const parts =
			snapshot?.match && snapshot.parsed
				? presenceParts(
						{
							title: snapshot.match.title,
							episode: snapshot.parsed.episode ?? null,
							startedAt: snapshot.startedAt,
							userName: snapshot.user.name ?? null,
							isPrivate: snapshot.match.private,
							playback: snapshot.playback,
						},
						settings,
						{ episode: (episode) => t("nowPlaying.episodeNumber", { episode }), watching: t("list.watching") },
						Date.now(),
					)
				: null;
		if (!snapshot?.match || !parts) {
			client.clearActivity();
			return;
		}
		const largeImage = snapshot.match.coverUrl.startsWith("https://") ? snapshot.match.coverUrl : proxiedCoverImage(snapshot.match.coverUrl);
		const assets: DiscordActivity["assets"] = {
			small_image: providerSmallImage(snapshot.user.provider),
		};
		if (parts.smallText) {
			assets.small_text = parts.smallText;
		}
		if (largeImage) {
			assets.large_image = largeImage;
		}
		lastTimes = steadyTimes(lastTimes, { start: parts.start, end: parts.end });
		const pageUrl = parts.button ? serviceAnimeUrl(snapshot.match.id) : undefined;
		if (pageUrl && assets.large_image) {
			assets.large_url = pageUrl;
		}
		client.setActivity({
			type: DiscordActivityType.Watching,
			name: parts.name,
			status_display_type: DiscordActivityStatusDisplayType.Name,
			details: parts.details,
			// Discord hides the button on your own profile; the title and cover link to the same page
			details_url: pageUrl,
			state: parts.state,
			timestamps: lastTimes.start ? lastTimes : undefined,
			assets,
			instance: false,
			buttons: pageUrl ? [{ label: serviceName(), url: pageUrl }] : undefined,
		});
	});
}

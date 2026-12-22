import { BROWSER_PROCESSES, MEDIA_PLAYERS, STREAMING_PROVIDERS, siteAddressPattern } from "../../lib/recognition-catalog";
import type { AppSettings } from "../../lib/schemas/app-settings";
import { connectedFilePath } from "./connections";
import { hana } from "./hana-client";
import type { NowPlayingMedia } from "./types";

export function processNames(settings: AppSettings): string[] {
	const names: string[] = [];
	if (settings.enableMediaPlayerDetection) {
		for (const player of MEDIA_PLAYERS) {
			if (settings.enabledMediaPlayers.includes(player.id)) {
				names.push(...player.processes);
			}
		}
		for (const player of settings.customMediaPlayers) {
			if (settings.enabledMediaPlayers.includes(player.id)) {
				names.push(player.process);
			}
		}
	}
	if (settings.enableStreamingDetection) {
		names.push(...BROWSER_PROCESSES);
		for (const provider of STREAMING_PROVIDERS) {
			if (!settings.enabledStreamingProviders.includes(provider.id)) {
				continue;
			}
			if (provider.processes) {
				names.push(...provider.processes);
			}
		}
	}
	return names;
}

export function titleNeedles(settings: AppSettings): string[] {
	if (!settings.enableStreamingDetection) {
		return [];
	}
	const own = enabledCustomSites(settings).map((site) => site.name);
	return [...STREAMING_PROVIDERS.filter((provider) => settings.enabledStreamingProviders.includes(provider.id)).map((provider) => provider.titlePattern), ...own];
}

function enabledCustomSites(settings: AppSettings) {
	return settings.customStreamingProviders.filter((site) => settings.enabledStreamingProviders.includes(site.id));
}

export function urlPatterns(settings: AppSettings): string[] {
	if (!settings.enableStreamingDetection) {
		return [];
	}
	return STREAMING_PROVIDERS.filter((provider) => settings.enabledStreamingProviders.includes(provider.id))
		.map((provider) => provider.urlPattern)
		.filter((pattern): pattern is string => Boolean(pattern))
		.concat(
			enabledCustomSites(settings)
				.filter((site) => site.address)
				.map((site) => siteAddressPattern(site.address)),
		);
}

export async function getNowPlayingMedia(settings: AppSettings, preferredWindowId?: string): Promise<NowPlayingMedia | null> {
	if (!settings.enableMediaPlayerDetection && !settings.enableStreamingDetection) {
		return null;
	}
	const names = processNames(settings);
	if (names.length === 0) {
		return null;
	}
	try {
		const hit = await hana.nowPlaying({
			processNames: names,
			browserNames: settings.enableStreamingDetection ? [...BROWSER_PROCESSES] : [],
			titleNeedles: titleNeedles(settings),
			urlPatterns: urlPatterns(settings),
			preferredWindowId,
		});
		if (!hit) {
			return null;
		}
		return {
			player: hit.player,
			windowId: hit.windowId,
			title: hit.title,
			filePath: hit.filePath ?? (await connectedFilePath(hit.player, settings)),
			url: hit.url,
			foreground: hit.foreground,
		};
	} catch {
		return null;
	}
}

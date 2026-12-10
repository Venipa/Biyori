import { describe, expect, test } from "bun:test";
import { appSettingsDefaultValues, appSettingsSchema } from "../../lib/schemas/app-settings";
import { processNames, titleNeedles, urlPatterns } from "./detect";

const base = appSettingsSchema.parse(appSettingsDefaultValues);

describe("custom entries reach hana only when enabled", () => {
	const settings = {
		...base,
		enableStreamingDetection: true,
		enabledStreamingProviders: ["site-on"],
		customStreamingProviders: [
			{ id: "site-on", name: "AnimeX", address: "animex.to/watch?x=1" },
			{ id: "site-off", name: "Other", address: "other.tv" },
		],
		enableMediaPlayerDetection: true,
		enabledMediaPlayers: ["player-on"],
		customMediaPlayers: [
			{ id: "player-on", name: "IINA", process: "iina" },
			{ id: "player-off", name: "Off", process: "offplayer" },
		],
	};

	test("sites", () => {
		expect(titleNeedles(settings)).toEqual(["AnimeX"]);
		expect(urlPatterns(settings)).toEqual(["animex\\.to/watch\\?x=1"]);
	});

	test("players", () => {
		const names = processNames(settings);
		expect(names).toContain("iina");
		expect(names).not.toContain("offplayer");
	});
});

import { log } from "@biyori/logger";
import { loadAppSettings, subscribeSettings } from "../settings";
import { requestScreenCapture } from "../track/hana-client";
import { initTracker } from "../track/tracker";
import { getDb } from "./database.service";
import { Service } from "./service";

/** macOS: lists Biyori under Screen Recording in System Settings (macOS no longer prompts); only Opera tab titles still need it. */
function requestScreenRecording(): void {
	if (process.platform !== "darwin" || !loadAppSettings().enableStreamingDetection) {
		return;
	}
	try {
		requestScreenCapture();
	} catch (error) {
		log.warn("screen recording request failed", error);
	}
}

export default class TrackerService extends Service {
	readonly name = "tracker";
	readonly order = 50;

	afterInit(): void {
		requestScreenRecording();
		subscribeSettings(requestScreenRecording);
		initTracker(getDb());
	}
}

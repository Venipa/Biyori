import { logger } from "@biyori/logger";
import type { AppSettings } from "../../lib/schemas/app-settings";
import { loadAppSettings, subscribeSettings } from "../settings";
import { initLibrary, restartLibraryWatch, scanLibrary } from "../track/library";
import { getDb } from "./database.service";
import { Service } from "./service";

export default class LibraryService extends Service {
	readonly name = "library";
	readonly order = 40;

	onInit(): void {
		initLibrary(getDb());
		// only what the watcher and the episode scan read: a theme or zoom change must not drop pending changes and re-walk the library
		const watchKey = (settings: AppSettings) =>
			JSON.stringify([settings.realtimeMonitor, settings.libraryFolders, settings.episodeScanEnabled, settings.episodeScanIntervalMinutes]);
		let lastKey = watchKey(loadAppSettings());
		let lastPatterns = loadAppSettings().ignoredFilePatterns;
		subscribeSettings(() => {
			const patterns = loadAppSettings().ignoredFilePatterns;
			if (patterns !== lastPatterns) {
				lastPatterns = patterns;
				// files already in the library have to leave, and files no longer ignored come back
				void scanLibrary().catch((error) => logger.warn("rescan after an ignore pattern change failed", error));
			}
			const key = watchKey(loadAppSettings());
			if (key === lastKey) {
				return;
			}
			lastKey = key;
			void restartLibraryWatch();
		});
	}

	afterInit(): void {
		void restartLibraryWatch();
	}
}

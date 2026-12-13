import type { AppSettings } from "../../lib/schemas/app-settings";
import { loadAppSettings, subscribeSettings } from "../settings";
import { initLibrary, restartLibraryWatch } from "../track/library";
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
		subscribeSettings(() => {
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

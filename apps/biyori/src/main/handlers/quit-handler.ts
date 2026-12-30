import { log } from "@biyori/logger";
import { is, platform } from "@electron-toolkit/utils";
import { app, type BrowserWindow } from "electron";
import { autoUpdater } from "electron-updater";
import { relaunchApp } from "../relaunch";
import { stopScrollGestures } from "../scroll-gesture";
import { loadAppSettings, subscribeSettings } from "../settings";
import { markSkipNextScan } from "../skip-scan";
import { stopLibraryWatch } from "../track/library";
import { askUnsaved, setUnsaved, setWindowFrozen } from "../unsaved";
import { windowManager } from "../windows";
import { isAppQuitting, markAppQuitting, shouldCancelWindowClose } from "./quit-policy";
import { destroyAppTray } from "./tray";
import { setTrayState } from "./tray-state";

export { isAppQuitting } from "./quit-policy";

let cleanupPromise: Promise<void> | null = null;

async function ensureCleanup(): Promise<void> {
	if (!cleanupPromise) {
		cleanupPromise = (async () => {
			stopLibraryWatch();
			destroyAppTray();
			stopScrollGestures();
			windowManager.destroyAll();
		})().catch((error) => {
			log.error("Error while running app cleanup during quit", error);
		});
	}
	return cleanupPromise;
}

async function finishQuit(then: () => void): Promise<void> {
	if (isAppQuitting()) {
		return;
	}
	markAppQuitting();
	await ensureCleanup();
	then();
}

function hideToTray(): void {
	setTrayState("hidden");
}

let closeToTrayEnabled = true;

function isCloseToTrayEnabled(): boolean {
	return closeToTrayEnabled;
}

function shouldHideToTray(forceQuit: boolean): boolean {
	return isCloseToTrayEnabled() && !forceQuit && !isAppQuitting();
}

/** Before any cleanup, so staying leaves a working app. True: the window asks, and `retry` runs if the user leaves. */
function askFirst(retry: () => void): boolean {
	const asking = askUnsaved(retry);
	if (asking) {
		setTrayState("visible");
	}
	return asking;
}

export async function requestQuit(forceQuit: boolean = false): Promise<void> {
	if (shouldHideToTray(forceQuit)) {
		hideToTray();
		return;
	}
	if (askFirst(() => void requestQuit(true))) {
		return;
	}
	await finishQuit(() => app.quit());
}

/** Persist cleanup, then relaunch. Skips tray minimize. `force` never asks: for when the running app cannot go on. */
export async function requestAppRelaunch(force = false): Promise<void> {
	if (!force && askFirst(() => void requestAppRelaunch())) {
		return;
	}
	await finishQuit(() => {
		// dev: the relaunched process would load a dev server that exits with this one (gray window); the switch applies on the next `bun dev`
		if (is.dev) {
			log.info("restart needed: run `bun dev` again to continue");
		} else {
			relaunchApp();
		}
		app.exit(0);
	});
}

/** Cleanup once, then electron-updater install. Idempotent via `quitting`. */
export async function requestQuitAndInstall(): Promise<void> {
	if (askFirst(() => void requestQuitAndInstall())) {
		return;
	}
	await finishQuit(() => {
		// the restarted app comes straight back: the library didn't change in those seconds
		try {
			markSkipNextScan();
		} catch (error) {
			log.warn("skip-scan marker not written", error);
		}
		autoUpdater.quitAndInstall(true, true);
	});
}

export function attachQuitHandler(window: BrowserWindow): void {
	closeToTrayEnabled = loadAppSettings().closeToTray;
	subscribeSettings((settings) => {
		closeToTrayEnabled = settings.closeToTray;
	});

	window.on("close", (ev) => {
		if (
			!shouldCancelWindowClose({
				quitting: isAppQuitting(),
			})
		) {
			return;
		}
		if (shouldHideToTray(false)) {
			ev.preventDefault();
			hideToTray();
			return;
		}
		ev.preventDefault();
		void requestQuit(true);
	});

	// a reload (the only unload the window can refuse: quitting destroys it); without a listener Electron cancels it silently
	window.webContents.on("will-prevent-unload", (ev) => {
		if (!askUnsaved(() => window.webContents.reload())) {
			ev.preventDefault();
		}
	});
	const gone = () => setUnsaved(false);
	window.webContents.on("render-process-gone", gone);
	window.on("closed", gone);
	window.on("unresponsive", () => setWindowFrozen(true));
	window.on("responsive", () => setWindowFrozen(false));

	app.on("before-quit", (ev) => {
		if (isAppQuitting()) {
			return;
		}
		ev.preventDefault();
		void requestQuit(true);
	});

	app.on("window-all-closed", () => {
		if (!platform.isMacOS || isAppQuitting()) {
			void requestQuit(true);
		}
	});

	if (is.dev) {
		if (platform.isWindows) {
			process.on("message", (data) => {
				if (data === "graceful-exit") {
					setUnsaved(false);
					void requestQuit(true);
				}
			});
		} else {
			process.on("SIGTERM", () => {
				setUnsaved(false);
				void requestQuit(true);
			});
		}
	}
}

import "./user-data";
import "./sentry";
import { logger } from "@biyori/logger";
import { t } from "@biyori/translations/i18n";
import { electronApp, optimizer } from "@electron-toolkit/utils";
import { app, type BrowserWindow, dialog } from "electron";
import { handleMediaProtocol, registerMediaScheme } from "./covers/protocol";
import { attachQuitHandler, isAppQuitting, requestQuit } from "./handlers/quit-handler";
import { createAppTray } from "./handlers/tray";
import { attachTrayState, setTrayState } from "./handlers/tray-state";
import { applyLinuxDisplayServer } from "./linux-display";
import { installBiyoriProtocol, startProtocolHandling } from "./protocol";
import { boot, scheduleAfterInit } from "./services";
import { loadAppSettings } from "./settings";
import { shouldSkipStartupScan } from "./skip-scan";
import { isStartupLaunch, syncLoginItem } from "./startup";
import { shouldStartInTray } from "./startup-login";
import { beginStep, endStep, failActiveSteps, planSteps } from "./startup-status";
import { runStartupScan } from "./track/library";
import { initElectronTrpc } from "./trpc-handler";
import { startUiLocaleSync } from "./ui-locale";
import { windowManager } from "./windows";

app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
applyLinuxDisplayServer();
registerMediaScheme();

const PAINT_TIMEOUT_MS = 15_000;

/** Resolves once the window painted, failed to load, died or closed, so startup never hangs on it. */
function waitUntilPainted(win: BrowserWindow, options: { afterLoad?: boolean } = {}): Promise<void> {
	return new Promise((resolve) => {
		let settled = false;
		const done = () => {
			if (settled) {
				return;
			}
			settled = true;
			clearTimeout(timer);
			resolve();
		};
		const timer = setTimeout(done, PAINT_TIMEOUT_MS);
		if (win.isDestroyed()) {
			done();
			return;
		}
		if (!options.afterLoad) win.once("ready-to-show", done); // ready-to-show is emitted before did-finish-load
		win.once("closed", done);
		win.webContents.once("did-finish-load", done);
		win.webContents.once("did-fail-load", done);
		win.webContents.once("render-process-gone", done);
	});
}

function openMainHidden(): BrowserWindow {
	const mainWindow = windowManager.open("main", {
		show: false,
		skipTaskbar: true,
		to: loadAppSettings().onboardingComplete ? undefined : "/onboarding",
	});
	attachTrayState(mainWindow);
	attachQuitHandler(mainWindow);
	return mainWindow;
}

function revealMain(mainWindow: BrowserWindow): void {
	if (isAppQuitting() || mainWindow.isDestroyed()) {
		return;
	}
	mainWindow.setSkipTaskbar(false);
	mainWindow.show();
	mainWindow.focus();
	const splash = windowManager.get("splash");
	if (splash && !splash.isDestroyed()) {
		windowManager.close("splash");
	}
}

function openSplash(): BrowserWindow {
	const splash = windowManager.open("splash");
	splash.on("closed", () => {
		if (isAppQuitting()) {
			return;
		}
		const main = windowManager.get("main");
		if (!main || main.isDestroyed() || !main.isVisible()) {
			void requestQuit(true);
		}
	});
	return splash;
}

async function start(): Promise<void> {
	electronApp.setAppUserModelId("net.venipa.biyori");
	app.on("browser-window-created", (_, window) => {
		optimizer.watchWindowShortcuts(window);
	});

	const settings = loadAppSettings();
	const hidden = shouldStartInTray(isStartupLaunch(), settings.autostartTray);
	const skipScan = shouldSkipStartupScan(process.argv);

	planSteps([
		{ id: "services", label: t("main.startup.services") },
		...(isStartupLaunch() || skipScan ? [] : [{ id: "library", label: t("main.startup.checkingLibrary") }]),
		{ id: "window", label: t("main.startup.window") },
	]);
	// trpc before services so the splash can stream their boot; tray launches skip the splash
	initElectronTrpc();
	if (!hidden) {
		await waitUntilPainted(openSplash(), { afterLoad: true });
	}

	await boot();
	// the splash was closed during boot: the app is quitting, do not open the tray and main window now
	if (isAppQuitting()) {
		return;
	}
	handleMediaProtocol();
	startUiLocaleSync();
	startProtocolHandling();
	try {
		syncLoginItem(settings);
	} catch (error) {
		// a read-only autostart folder must not stop the app from opening
		logger.warn("autostart sync failed", error);
	}
	createAppTray(() => {
		void requestQuit(true);
	});
	const suppressActivateUntil = hidden ? Date.now() + 1500 : 0;
	app.on("activate", () => {
		if (Date.now() < suppressActivateUntil) {
			return;
		}
		setTrayState("visible");
	});

	beginStep("window", t("main.startup.window"));
	const mainWindow = openMainHidden();
	// subscribe before the scan so ready-to-show is not missed
	const painted = hidden ? Promise.resolve() : waitUntilPainted(mainWindow);
	if (skipScan) {
		logger.info("startup library scan skipped");
	} else if (isStartupLaunch()) {
		// login launch: get to the tray/window fast, progress shows in the activity center
		void runStartupScan();
	} else {
		beginStep("library", t("main.startup.checkingLibrary"));
		await runStartupScan();
		endStep("library");
	}
	if (hidden) {
		setTrayState("hidden");
	}
	await painted;
	endStep("window");
	scheduleAfterInit();
	if (!hidden) {
		// let the splash draw the full bar (width transition ~150ms) before the main window covers it
		await new Promise((resolve) => setTimeout(resolve, 200));
		revealMain(mainWindow);
	}
	logger.info("started");
}

if (!app.requestSingleInstanceLock()) {
	app.quit();
} else {
	installBiyoriProtocol();

	app
		.whenReady()
		.then(start)
		.catch((error: unknown) => {
			logger.error("startup failed", error);
			const message = error instanceof Error ? error.message : String(error);
			failActiveSteps(message);
			dialog.showErrorBox(t("main.startup.failed"), message);
			app.exit(1);
		});
}

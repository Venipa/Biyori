import { t } from "@biyori/translations/i18n";
import { platform } from "@electron-toolkit/utils";
import { Menu, nativeImage, Tray } from "electron";
import icon from "../../../resources/biyori-frame32x.png?asset";
import iconWin from "../../../resources/icon.ico?asset";
import { requestOpenSettings } from "../open-settings";
import { loadAppSettings, patchAppSettings, subscribeSettings } from "../settings";
import { getSyncSnapshot, requestAniListSync, subscribeSyncStatus } from "../sync";
import { confirmPendingUpdate, getNowPlayingSnapshot, skipPendingUpdate, subscribeNowPlaying } from "../track/tracker";
import { applyAppUpdate, getUpdateState, subscribeUpdateState } from "../updater";
import { type TrayActions, trayMenuTemplate } from "./tray-menu";
import { setTrayState } from "./tray-state";

let tray: Tray | null = null;
let stopLinuxRefresh: (() => void) | null = null;

function trayImage(): Electron.NativeImage | string {
	const image = nativeImage.createFromPath(platform.isWindows ? iconWin : icon);
	if (image.isEmpty()) {
		return icon;
	}
	if (process.platform === "darwin") {
		return image.resize({ width: 16, height: 16 });
	}
	return image;
}

function buildMenu(onQuit: () => void): Electron.Menu {
	const settings = loadAppSettings();
	const update = getUpdateState();
	const actions: TrayActions = {
		show: () => setTrayState("visible"),
		confirmUpdate: () => void confirmPendingUpdate(),
		skipUpdate: () => void skipPendingUpdate(),
		sync: () => requestAniListSync(),
		setRecognition: (on) => patchAppSettings({ enableRecognition: on }),
		setSharing: (on) => patchAppSettings({ updateRichPresence: on }),
		installUpdate: () => void applyAppUpdate(),
		openSettings: () => {
			setTrayState("visible");
			requestOpenSettings();
		},
		quit: onQuit,
	};
	return Menu.buildFromTemplate(
		trayMenuTemplate(
			{
				nowPlaying: getNowPlayingSnapshot(),
				sync: getSyncSnapshot(),
				updateReadyVersion: update.updateReady ? update.remoteVersion : null,
				recognition: settings.enableRecognition,
				sharing: settings.updateRichPresence,
				isMac: platform.isMacOS,
			},
			actions,
		),
	);
}

/** Linux trays get no clicks on most desktops, so the menu is set ahead and kept current; elsewhere it is built when opened. */
function keepLinuxMenuFresh(created: Tray, onQuit: () => void): () => void {
	const refresh = (): void => {
		if (!created.isDestroyed()) {
			created.setContextMenu(buildMenu(onQuit));
		}
	};
	refresh();
	const stops = [
		subscribeNowPlaying((_, clockOnly) => {
			if (!clockOnly) {
				refresh();
			}
		}),
		subscribeSyncStatus(refresh),
		subscribeUpdateState(refresh),
		subscribeSettings(refresh),
	];
	// "Last synced … ago" ages without any event
	const timer = setInterval(refresh, 60_000);
	return () => {
		clearInterval(timer);
		for (const stop of stops) {
			stop();
		}
	};
}

export function createAppTray(onQuit: () => void): Tray {
	destroyAppTray();
	const created = new Tray(trayImage());
	tray = created;
	created.setToolTip(t("shell.biyori"));
	const popUp = (): void => created.popUpContextMenu(buildMenu(onQuit));

	if (platform.isMacOS) {
		// menu bar icons open their menu on either click
		created.setIgnoreDoubleClickEvents(true);
		created.on("click", popUp);
		created.on("right-click", popUp);
	} else if (platform.isWindows) {
		created.on("click", () => setTrayState("visible"));
		created.on("right-click", popUp);
	} else {
		created.on("click", () => setTrayState("visible"));
		stopLinuxRefresh = keepLinuxMenuFresh(created, onQuit);
	}

	return created;
}

export function destroyAppTray(): void {
	stopLinuxRefresh?.();
	stopLinuxRefresh = null;
	tray?.destroy();
	tray = null;
}

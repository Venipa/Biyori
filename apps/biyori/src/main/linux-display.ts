import { is } from "@electron-toolkit/utils";
import { app } from "electron";
import type { LinuxDisplayServer } from "../lib/schemas/app-settings";
import { loadAppSettings } from "./settings";

/** Marks our own relaunch, so a display server Chromium refuses never turns into a restart loop. */
const RELAUNCHED_SWITCH = "biyori-display-relaunched";

/** The setting this process started with; a saved change waits for the next start. */
let startedWith: LinuxDisplayServer = "auto";

/**
 * What Chromium runs on. It resolves the display server before any app code runs and writes the result back as
 * --ozone-platform (Electron 38.2+ defaults to auto), so the switch tells what this process really uses.
 * Without it Chromium used its old default, X11.
 */
function runningDisplayServer(): "x11" | "wayland" {
	return app.commandLine.getSwitchValue("ozone-platform") === "wayland" ? "wayland" : "x11";
}

/**
 * Linux: run on the display server picked in Settings → Advanced. Appending the switch here is too late (and would
 * hand child processes a backend the browser isn't using), so only a real mismatch relaunches, once, with the flag.
 * Pinning what auto already picks costs nothing. True when this process is being replaced.
 */
export function applyLinuxDisplayServer(): boolean {
	if (process.platform !== "linux") {
		return false;
	}
	startedWith = loadAppSettings().linuxDisplayServer;
	// dev: a relaunch would lose the dev server
	if (startedWith === "auto" || startedWith === runningDisplayServer() || app.commandLine.hasSwitch(RELAUNCHED_SWITCH) || is.dev) {
		return false;
	}
	// an AppImage runs from a mount that disappears with this process: relaunch the image itself
	app.relaunch({
		execPath: process.env.APPIMAGE ?? process.execPath,
		args: [...process.argv.slice(1).filter((arg) => !arg.startsWith("--ozone-platform")), `--ozone-platform=${startedWith}`, `--${RELAUNCHED_SWITCH}`],
	});
	app.exit(0);
	return true;
}

/** For the settings page: what runs now and what the process started with. */
export function linuxDisplayState(): { linux: boolean; running: "x11" | "wayland"; startedWith: LinuxDisplayServer } {
	return { linux: process.platform === "linux", running: runningDisplayServer(), startedWith };
}

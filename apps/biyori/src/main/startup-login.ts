import { basename } from "node:path";
import { t } from "@biyori/translations/i18n";

export const STARTUP_FLAG = "--startup";

/** Skips the startup library scan and matching (dev runs, the restart after an update); the watcher and the periodic scan still run. */
export const SKIP_SCAN_FLAG = "--skip-scan";

/** A skip marker older than this is from an update that never restarted; the next manual start scans as usual. */
export const SKIP_MARKER_MAX_AGE_MS = 10 * 60 * 1000;

export function markerSkipsScan(writtenAt: number, now: number): boolean {
	return Number.isFinite(writtenAt) && now - writtenAt >= 0 && now - writtenAt <= SKIP_MARKER_MAX_AGE_MS;
}

export type LoginLaunchInfo = {
	wasOpenedAtLogin?: boolean;
};

export function argvIsStartupLaunch(argv: readonly string[], login: LoginLaunchInfo = {}): boolean {
	if (argv.includes(STARTUP_FLAG)) {
		return true;
	}
	return Boolean(login.wasOpenedAtLogin);
}

export function shouldStartInTray(startupLaunch: boolean, autostartTray: boolean): boolean {
	return startupLaunch && autostartTray;
}

export function quoteDesktopExecArg(value: string): string {
	if (/^[A-Za-z0-9_./:=+-]+$/.test(value)) {
		return value;
	}
	return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export function linuxAutostartDesktopEntry(opts: { name: string; execArgs: readonly string[] }): string {
	const exec = opts.execArgs.map(quoteDesktopExecArg).join(" ");
	return [
		"[Desktop Entry]",
		"Type=Application",
		"Version=1.0",
		`Name=${opts.name}`,
		`Comment=${t("main.startup.comment")}`,
		`Exec=${exec}`,
		"Terminal=false",
		"StartupNotify=false",
		"X-GNOME-Autostart-enabled=true",
		"",
	].join("\n");
}

export function windowsLoginItemArgs(execPath: string): string[] {
	return ["--processStart", `"${basename(execPath)}"`, STARTUP_FLAG];
}

import { app } from "electron";

/** Marks a relaunch that forces a display server, so one Chromium refuses never turns into a restart loop. */
export const DISPLAY_RELAUNCHED_SWITCH = "biyori-display-relaunched";

/**
 * Arguments for the next start. After a display server relaunch, the switches it added are dropped: kept, they would
 * pin the old choice and hide a new one from Settings → Advanced.
 */
export function relaunchArgs(argv: readonly string[]): string[] {
	const args = argv.slice(1);
	if (!args.includes(`--${DISPLAY_RELAUNCHED_SWITCH}`)) {
		return args;
	}
	return args.filter((arg) => arg !== `--${DISPLAY_RELAUNCHED_SWITCH}` && !arg.startsWith("--ozone-platform="));
}

/** Starts the app again once this process exits. */
export function relaunchApp(args: string[] = relaunchArgs(process.argv)): void {
	// an AppImage runs from a mount that disappears with this process: relaunch the image itself
	app.relaunch({ execPath: process.env.APPIMAGE ?? process.execPath, args });
}

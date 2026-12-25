import { spawn } from "node:child_process";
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

/**
 * Closes what it inherited from us (sockets, files, the pipe that keeps our mount alive), waits for stdin to close,
 * which happens when we exit, and becomes the new app. Needs bash: dash can't close descriptors above 9.
 */
const START_AFTER_EXIT = `
for fd in /proc/$$/fd/*; do
	fd=\${fd##*/}
	((fd > 2)) && exec {fd}>&-
done
read -r _
exec "$@" </dev/null
`;

/** Starts the app again once this process exits. */
export function relaunchApp(args: string[] = relaunchArgs(process.argv)): void {
	const appImage = process.env.APPIMAGE;
	if (!appImage) {
		app.relaunch({ args });
		return;
	}
	// An AppImage runs from a mount that disappears with this process, so the image itself has to start again. Not with
	// app.relaunch: its helper runs with no_new_privs, which stops the setuid fusermount from mounting the image.
	spawn("bash", ["-c", START_AFTER_EXIT, "bash", appImage, ...args], { detached: true, stdio: ["pipe", "ignore", "ignore"] }).unref();
}

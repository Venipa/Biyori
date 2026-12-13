import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { app } from "electron";
import { markerSkipsScan, SKIP_SCAN_FLAG } from "./startup-login";

function markerPath(): string {
	return join(app.getPath("userData"), "skip-next-scan");
}

/** The updater restarts the app itself and takes no arguments, so the skip is handed over in a file. */
export function markSkipNextScan(): void {
	writeFileSync(markerPath(), String(Date.now()), "utf8");
}

/** Reads and removes the one-shot marker, so only the restart right after it skips. */
function consumeSkipMarker(): boolean {
	try {
		const writtenAt = Number(readFileSync(markerPath(), "utf8"));
		rmSync(markerPath(), { force: true });
		return markerSkipsScan(writtenAt, Date.now());
	} catch {
		return false;
	}
}

export function shouldSkipStartupScan(argv: readonly string[]): boolean {
	// consume the marker even when the flag is set, so it can't leak into a later start
	const marked = consumeSkipMarker();
	return argv.includes(SKIP_SCAN_FLAG) || marked;
}

import { rmSync } from "node:fs";
import { join } from "node:path";
import { appRootDir } from "../lib/app-paths";

const MAX_KEYS = 80;

// memory only: a persisted key would swallow a rewatch or a manual progress decrease; canApplyProgress stops duplicate writes after a restart
let keys: string[] = [];
let legacyRemoved = false;

function removeLegacyFile(): void {
	if (legacyRemoved) {
		return;
	}
	legacyRemoved = true;
	try {
		rmSync(join(appRootDir(), "applied-playback.json"), { force: true });
	} catch {
		/* best effort */
	}
}

export function wasPlaybackApplied(key: string): boolean {
	removeLegacyFile();
	return keys.includes(key);
}

export function rememberPlaybackApplied(key: string): void {
	removeLegacyFile();
	keys = keys.filter((item) => item !== key);
	keys.push(key);
	if (keys.length > MAX_KEYS) {
		keys = keys.slice(-MAX_KEYS);
	}
}

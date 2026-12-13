import path from "node:path";
import { log } from "@biyori/logger";
import { app } from "electron";
import { handleBiyoriDeepLink } from "./anilist/connect";
import { setTrayState } from "./handlers/tray-state";
import { handleMalDeepLink } from "./mal/connect";

const PROTOCOL = "biyori";

// every link that arrives before start: an AniList and a MAL callback can both land during boot
const pending: string[] = [];
let live = false;

// tokens never go to the log, dev builds included (dev logs get shared too)
export function redactDeepLink(raw: string): string {
	return raw.replace(/(access_token|refresh_token|code)=[^&"'#]+/gi, "$1=<redacted>");
}

export function urlFromArgv(argv: string[]): string | null {
	for (const arg of argv) {
		const trimmed = arg.trim().replace(/^["']+|["']+$/g, "");
		if (trimmed.startsWith(`${PROTOCOL}://`)) {
			return trimmed;
		}
	}
	return null;
}

export function installBiyoriProtocol(): void {
	if (process.defaultApp && process.argv[1]) {
		app.setAsDefaultProtocolClient(PROTOCOL, process.execPath, [path.resolve(process.argv[1])]);
	} else {
		app.setAsDefaultProtocolClient(PROTOCOL);
	}
	app.on("open-url", (event, url) => {
		event.preventDefault();
		log.debug("protocol open-url", redactDeepLink(url));
		receiveDeepLink(url);
	});
	app.on("second-instance", (_event, argv) => {
		const url = urlFromArgv(argv);
		log.debug("protocol second-instance", {
			found: Boolean(url),
			argv: argv.map(redactDeepLink),
		});
		if (url) {
			receiveDeepLink(url);
		}
		setTrayState("visible");
	});
}

export function startProtocolHandling(): void {
	if (live) {
		return;
	}
	live = true;
	const fromArgv = urlFromArgv(process.argv);
	const urls = pending.length > 0 ? pending.splice(0) : fromArgv ? [fromArgv] : [];
	log.debug("protocol flush", {
		hadPending: urls.length > 0 && urls[0] !== fromArgv,
		fromArgv: fromArgv ? redactDeepLink(fromArgv) : null,
		argv: process.argv.map(redactDeepLink),
	});
	for (const url of urls) {
		receiveDeepLink(url);
	}
}

function receiveDeepLink(raw: string): void {
	log.debug("protocol receive", { live, url: redactDeepLink(raw) });
	if (!live) {
		pending.push(raw);
		return;
	}
	void handleMalDeepLink(raw).then((handled) => {
		if (!handled) {
			void handleBiyoriDeepLink(raw);
		}
	});
	setTrayState("visible");
}

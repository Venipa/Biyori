import { createServer, type Server } from "node:http";
import { logger } from "@biyori/logger";
import { t } from "@biyori/translations/i18n";
import type { AppSettings } from "../../lib/schemas/app-settings";
import { setAppNotice } from "../notice";
import type { NowPlayingSnapshot } from "../track/types";

let server: Server | null = null;
let snapshot: NowPlayingSnapshot | null = null;
let boundPort = 0;

export function setNowPlayingForHttp(next: NowPlayingSnapshot): void {
	snapshot = next;
}

export function isLocalHost(host: string | undefined, port: number): boolean {
	return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

export function restartHttpServer(settings: AppSettings): void {
	if (server && settings.enableHttp && boundPort === settings.httpPort) {
		return;
	}
	if (server) {
		server.close();
		server = null;
		boundPort = 0;
	}
	if (!settings.enableHttp) {
		return;
	}
	const port = settings.httpPort;
	const next = createServer((req, res) => {
		// DNS rebinding: a web page reaching 127.0.0.1 under its own host name is refused
		if (!isLocalHost(req.headers.host, port)) {
			res.statusCode = 403;
			res.end();
			return;
		}
		res.setHeader("content-type", "application/json");
		const match = snapshot?.match && !snapshot.match.private ? snapshot.match : null;
		res.end(
			JSON.stringify({
				playing: Boolean(match),
				title: match?.title ?? null,
				episode: match ? (snapshot?.parsed?.episode ?? null) : null,
				player: match ? (snapshot?.media?.player ?? null) : null,
				id: match?.id ?? null,
			}),
		);
	});
	next.on("error", (error) => {
		logger.warn("http share server failed", error);
		// a taken port is saved like any other value; without this the server is silently dead
		setAppNotice(t("main.http.portFailed", { port, reason: error.message }), { toast: true });
		if (server === next) {
			server = null;
			boundPort = 0;
		}
	});
	server = next;
	next.listen(settings.httpPort, "127.0.0.1");
	boundPort = settings.httpPort;
}

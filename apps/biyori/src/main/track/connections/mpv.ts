import { connect } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PlayerConnection, PlayerProgress } from "./index";

const PROPERTIES = ["path", "time-pos", "duration", "pause"] as const;
const TIMEOUT_MS = 250;

/** mpv answers each get_property with its request_id; events ({"event":"pause"}) arrive in between and are skipped. */
export function mpvProgressFromLines(lines: string[]): PlayerProgress | null {
	const values = new Map<number, unknown>();
	for (const line of lines) {
		let reply: { request_id?: unknown; error?: unknown; data?: unknown };
		try {
			reply = JSON.parse(line);
		} catch {
			continue;
		}
		if (typeof reply.request_id === "number") {
			values.set(reply.request_id, reply.error === "success" ? reply.data : null);
		}
	}
	if (values.size < PROPERTIES.length) {
		return null;
	}
	const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
	const path = values.get(1);
	return {
		filePath: typeof path === "string" && path ? path : null,
		position: num(values.get(2)),
		duration: num(values.get(3)),
		paused: values.get(4) === true,
	};
}

function query(address: string): Promise<PlayerProgress | null> {
	return new Promise((resolve) => {
		const socket = connect(address);
		let buffer = "";
		const lines: string[] = [];
		const done = (value: PlayerProgress | null) => {
			clearTimeout(timer);
			socket.destroy();
			resolve(value);
		};
		const timer = setTimeout(() => done(null), TIMEOUT_MS);
		socket.on("error", () => done(null));
		socket.on("connect", () => {
			socket.write(PROPERTIES.map((name, index) => `${JSON.stringify({ command: ["get_property", name], request_id: index + 1 })}\n`).join(""));
		});
		socket.on("data", (chunk) => {
			buffer += chunk.toString("utf8");
			const parts = buffer.split("\n");
			buffer = parts.pop() ?? "";
			lines.push(...parts);
			const progress = mpvProgressFromLines(lines);
			if (progress) {
				done(progress);
			}
		});
	});
}

export const mpvConnection: PlayerConnection = {
	id: "mpv",
	processes: ["mpv", "mpvnet"],
	// shortcut: fixed names only; per-process names (mpv-<pid>) need the pid from hana, add it when someone asks
	autoAddresses() {
		if (process.platform === "win32") {
			return ["mpvsocket", "mpv-pipe", "mpvnet", "mpvpipe"].map((name) => `\\\\.\\pipe\\${name}`);
		}
		const paths = ["/tmp/mpvsocket", "/tmp/mpv-socket"];
		if (process.platform === "darwin") {
			paths.push(join(homedir(), "Library/Application Support/mpv/socket"));
		}
		if (process.env.XDG_RUNTIME_DIR) {
			paths.push(join(process.env.XDG_RUNTIME_DIR, "mpv"));
		}
		return paths;
	},
	setupLine() {
		return process.platform === "win32" ? "input-ipc-server=\\\\.\\pipe\\mpvsocket" : "input-ipc-server=/tmp/mpvsocket";
	},
	read: query,
};

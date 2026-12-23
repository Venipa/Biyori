import { readdirSync } from "node:fs";
import { connect } from "node:net";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { PlayerConnection, PlayerLink, PlayerProgress } from "./index";
import { PROMPT_KEY } from "./prompt-key";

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

type MpvState = { filePath: string | null; position: number | null; duration: number | null; paused: boolean };

/** Folds one observe_property event into the state; true when a shown value changed (position by whole seconds). */
export function applyMpvEvent(state: MpvState, line: string): boolean {
	let event: { event?: unknown; name?: unknown; data?: unknown };
	try {
		event = JSON.parse(line);
	} catch {
		return false;
	}
	if (event.event !== "property-change") {
		return false;
	}
	const num = typeof event.data === "number" && Number.isFinite(event.data) ? event.data : null;
	switch (event.name) {
		case "path": {
			const next = typeof event.data === "string" && event.data ? event.data : null;
			const changed = next !== state.filePath;
			state.filePath = next;
			if (changed) {
				// the old file's position must not count for the new one
				state.position = null;
			}
			return changed;
		}
		case "time-pos": {
			const changed = (num == null) !== (state.position == null) || (num != null && state.position != null && Math.floor(num) !== Math.floor(state.position));
			state.position = num;
			return changed;
		}
		case "duration": {
			const changed = num !== state.duration;
			state.duration = num;
			return changed;
		}
		case "pause": {
			const changed = (event.data === true) !== state.paused;
			state.paused = event.data === true;
			return changed;
		}
		default:
			return false;
	}
}

/** Rough width of bold text at this size: mpv can't measure it, and the box only needs to be wide enough. */
function textWidth(text: string, size: number): number {
	return [...text].reduce((width, char) => width + (char.charCodeAt(0) > 0x2e80 ? size : size * 0.58), 0);
}

/** The prompt as ASS drawing commands for a 720 px high picture: dark box, bold text, grey key hint. */
export function promptOverlay(text: string, hint: string, width: number): string {
	const plain = (value: string) => value.replaceAll("\\", "/").replaceAll("{", "(").replaceAll("}", ")");
	const boxWidth = Math.round(textWidth(text, 22) + textWidth(hint, 18) + 56);
	const [left, right, top, middle] = [Math.round(width) - 40 - boxWidth, Math.round(width) - 40, 560, 583];
	const flat = "\\bord0\\shad0";
	return [
		`{\\an7\\pos(${left},${top})${flat}\\1c&H141414&\\1a&H18&\\p1}m 0 0 l ${boxWidth} 0 ${boxWidth} 46 0 46{\\p0}`,
		`{\\an4\\pos(${left + 16},${middle})${flat}\\b1\\fs22\\1c&HFFFFFF&}${plain(text)}`,
		`{\\an6\\pos(${right - 16},${middle})${flat}\\b0\\fs18\\1c&HB4B4B4&}${plain(hint)}`,
	].join("\n");
}

const PROMPT_SECTION = "biyori-prompt";

/** Keeps one connection open; mpv pushes each property change, so the tracker hears seeks and pauses at once. */
function watch(address: string, onChange: (progress: PlayerProgress) => void, onEnd: () => void): PlayerLink {
	const socket = connect(address);
	const state: MpvState = { filePath: null, position: null, duration: null, paused: false };
	const replies = new Map<number, (data: unknown) => void>();
	let lastRequest = 0;
	let buffer = "";
	let ended = false;
	let promptId = 0;
	const close = () => {
		ended = true;
		socket.destroy();
		for (const reply of replies.values()) {
			reply(null);
		}
		replies.clear();
	};
	const end = () => {
		if (!ended) {
			close();
			onEnd();
		}
	};
	/** Resolves to the reply's data; null when mpv refuses or the connection ends. */
	const send = (command: unknown): Promise<unknown> => {
		if (ended) {
			return Promise.resolve(null);
		}
		lastRequest += 1;
		const id = lastRequest;
		return new Promise((resolve) => {
			replies.set(id, resolve);
			socket.write(`${JSON.stringify({ command, request_id: id })}\n`);
		});
	};
	const settle = (line: string) => {
		try {
			const reply = JSON.parse(line) as { request_id?: number; error?: string; data?: unknown };
			const resolve = reply.request_id == null ? undefined : replies.get(reply.request_id);
			if (resolve && reply.request_id != null) {
				replies.delete(reply.request_id);
				resolve(reply.error === "success" ? (reply.data ?? null) : null);
			}
		} catch {
			// not JSON: nothing waits for it
		}
	};
	socket.on("error", end);
	socket.on("close", end);
	socket.on("connect", () => {
		socket.write(PROPERTIES.map((name, index) => `${JSON.stringify({ command: ["observe_property", index + 1, name] })}\n`).join(""));
	});
	socket.on("data", (chunk) => {
		buffer += chunk.toString("utf8");
		const parts = buffer.split("\n");
		buffer = parts.pop() ?? "";
		let changed = false;
		for (const line of parts) {
			settle(line);
			changed = applyMpvEvent(state, line) || changed;
		}
		if (changed) {
			onChange({ ...state });
		}
	});
	return {
		stop: close,
		seek(seconds) {
			void send(["no-osd", "seek", seconds, "absolute+exact"]);
		},
		async chapters() {
			const list = await send(["get_property", "chapter-list"]);
			return Array.isArray(list) ? list.map((chapter) => ({ title: String(chapter?.title ?? ""), time: Number(chapter?.time) || 0 })) : [];
		},
		setChapters(chapters) {
			void send(["set_property", "chapter-list", chapters]);
		},
		prompt(prompt) {
			promptId += 1;
			const id = promptId;
			if (!prompt) {
				void send({ name: "osd-overlay", id: 1, format: "none", data: "" });
				void send(["disable-section", PROMPT_SECTION]);
				return;
			}
			void (async () => {
				const size = (await send(["get_property", "osd-dimensions"])) as { w?: number; h?: number } | null;
				if (id !== promptId) {
					return;
				}
				// shortcut: placed for the window as it is now; redraw on osd-dimensions if a resize during a prompt bothers someone
				const width = size?.w && size.h ? (720 * size.w) / size.h : 1280;
				void send({ name: "osd-overlay", id: 1, format: "ass-events", data: promptOverlay(prompt.text, prompt.hint, width), res_x: Math.round(width), res_y: 720, z: 10 });
				// mpv drops the section and the overlay by itself when this connection closes
				void send(["define-section", PROMPT_SECTION, `${PROMPT_KEY.toUpperCase()} no-osd seek ${prompt.target} absolute+exact`, "force"]);
				void send(["enable-section", PROMPT_SECTION, "allow-hide-cursor+allow-vo-dragging"]);
			})();
		},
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

/** Syncplay starts mpv with its own --input-ipc-server, random per run, which overrides the line in mpv.conf. */
export function syncplayAddresses(platform: NodeJS.Platform, dir: string): string[] {
	let names: string[];
	try {
		names = readdirSync(dir);
	} catch {
		return [];
	}
	// folders left by a crashed Syncplay stay in the list: connecting to their dead socket fails at once
	return platform === "win32"
		? names.filter((name) => name.startsWith("syncplay-mpv-")).map((name) => `${dir}${name}`)
		: names.filter((name) => name.startsWith("syncplay-")).map((name) => join(dir, name, "mpv-socket"));
}

function syncplayDir(): string {
	if (process.platform === "win32") {
		return "\\\\.\\pipe\\";
	}
	return (process.platform !== "darwin" && process.env.XDG_RUNTIME_DIR) || tmpdir();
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
	discoverAddresses: () => syncplayAddresses(process.platform, syncplayDir()),
	setupLine() {
		return process.platform === "win32" ? "input-ipc-server=\\\\.\\pipe\\mpvsocket" : "input-ipc-server=/tmp/mpvsocket";
	},
	read: query,
	watch,
};

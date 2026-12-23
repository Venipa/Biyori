import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectedFilePath, playedPercent, readConnection, readPlayerProgress, samePlaybackFile } from "./index";
import { applyMpvEvent, mpvConnection, mpvProgressFromLines, syncplayAddresses } from "./mpv";

describe("mpv connection", () => {
	test("skips event lines and reads the replies by request_id", () => {
		const lines = [
			'{"event":"pause"}',
			'{"data":"D:\\\\Anime\\\\Frieren\\\\05.mkv","request_id":1,"error":"success"}',
			'{"data":586.2,"request_id":2,"error":"success"}',
			'{"event":"unpause"}',
			'{"data":1420.0,"request_id":3,"error":"success"}',
			'{"data":false,"request_id":4,"error":"success"}',
		];
		expect(mpvProgressFromLines(lines)).toEqual({ filePath: "D:\\Anime\\Frieren\\05.mkv", position: 586.2, duration: 1420, paused: false });
		expect(mpvProgressFromLines(lines.slice(0, 3))).toBeNull();
	});

	test("an unavailable duration gives no percent", () => {
		const progress = mpvProgressFromLines([
			'{"data":"a.mkv","request_id":1,"error":"success"}',
			'{"request_id":2,"error":"property unavailable"}',
			'{"request_id":3,"error":"property unavailable"}',
			'{"data":false,"request_id":4,"error":"success"}',
		]);
		expect(progress?.position).toBeNull();
		expect(progress && playedPercent(progress)).toBeNull();
		expect(playedPercent({ filePath: null, position: 10, duration: 0, paused: false })).toBeNull();
	});

	test("reads a live pipe or socket", async () => {
		const address = process.platform === "win32" ? `\\\\.\\pipe\\biyori-test-${process.pid}` : join(tmpdir(), `biyori-test-${process.pid}.sock`);
		const server = createServer((socket) => {
			socket.on("data", () => {
				socket.write('{"event":"playback-restart"}\n');
				socket.write(
					'{"data":"/a/05.mkv","request_id":1,"error":"success"}\n{"data":60,"request_id":2,"error":"success"}\n{"data":120,"request_id":3,"error":"success"}\n{"data":true,"request_id":4,"error":"success"}\n',
				);
			});
		});
		await new Promise<void>((resolve) => server.listen(address, resolve));
		try {
			expect(await mpvConnection.read(address)).toEqual({ filePath: "/a/05.mkv", position: 60, duration: 120, paused: true });
			expect(await mpvConnection.read(`${address}-missing`)).toBeNull();
			expect(await connectedFilePath("mpvnet", { playerConnectionAddresses: { mpv: address } })).toBe("/a/05.mkv");
		} finally {
			server.close();
		}
	});
});

describe("mpv commands", () => {
	test("reads chapters, seeks, and the prompt binds its key to the target", async () => {
		const address = process.platform === "win32" ? `\\\\.\\pipe\\biyori-link-${process.pid}` : join(tmpdir(), `biyori-link-${process.pid}.sock`);
		const commands: unknown[] = [];
		const answers: Record<string, unknown> = { "chapter-list": [{ title: "Intro", time: 68 }, { time: 158 }], "osd-dimensions": { w: 1920, h: 1080 } };
		const server = createServer((socket) => {
			let buffer = "";
			socket.on("data", (chunk) => {
				buffer += chunk;
				const lines = buffer.split("\n");
				buffer = lines.pop() ?? "";
				for (const { command, request_id } of lines.map((line) => JSON.parse(line))) {
					if (command[0] !== "observe_property") {
						commands.push(command);
						socket.write(`${JSON.stringify({ request_id, error: "success", data: answers[command[1]] })}\n`);
					}
				}
			});
		});
		await new Promise<void>((resolve) => server.listen(address, resolve));
		const link = mpvConnection.watch?.(
			address,
			() => {},
			() => {},
		);
		try {
			expect(await link?.chapters()).toEqual([
				{ title: "Intro", time: 68 },
				{ title: "", time: 158 },
			]);
			link?.seek(158.4);
			link?.prompt({ text: "Skip {opening}", hint: "Tab", target: 158.4 });
			// answered last, so everything before it has arrived
			await new Promise((resolve) => setTimeout(resolve, 100));
			expect(commands).toContainEqual(["no-osd", "seek", 158.4, "absolute+exact"]);
			expect(commands).toContainEqual(["define-section", "biyori-prompt", "TAB no-osd seek 158.4 absolute+exact", "force"]);
			const overlay = commands.find((command) => (command as { name?: string }).name === "osd-overlay") as { data: string; res_x: number };
			expect(overlay.res_x).toBe(1280);
			expect(overlay.data).toContain("Skip (opening)");
		} finally {
			link?.stop();
			server.close();
		}
		expect(await link?.chapters()).toEqual([]);
	});
});

describe("mpv push events", () => {
	test("position changes count only per whole second; pause and path count at once", () => {
		const state: Parameters<typeof applyMpvEvent>[0] = { filePath: null, position: null, duration: null, paused: false };
		expect(applyMpvEvent(state, '{"event":"property-change","id":1,"name":"path","data":"/a/05.mkv"}')).toBe(true);
		expect(applyMpvEvent(state, '{"event":"property-change","id":2,"name":"time-pos","data":10.1}')).toBe(true);
		expect(applyMpvEvent(state, '{"event":"property-change","id":2,"name":"time-pos","data":10.9}')).toBe(false);
		expect(applyMpvEvent(state, '{"event":"property-change","id":2,"name":"time-pos","data":11.0}')).toBe(true);
		expect(applyMpvEvent(state, '{"event":"property-change","id":4,"name":"pause","data":true}')).toBe(true);
		expect(applyMpvEvent(state, '{"request_id":0,"error":"success"}')).toBe(false);
		expect(state).toEqual({ filePath: "/a/05.mkv", position: 11, duration: null, paused: true });
	});

	test("watch streams changes from a live pipe and reports its end", async () => {
		const address = process.platform === "win32" ? `\\\\.\\pipe\\biyori-watch-${process.pid}` : join(tmpdir(), `biyori-watch-${process.pid}.sock`);
		const server = createServer((socket) => {
			socket.once("data", () => {
				socket.write('{"event":"property-change","id":1,"name":"path","data":"/a/05.mkv"}\n{"event":"property-change","id":2,"name":"time-pos","data":3.2}\n');
				setTimeout(() => socket.end('{"event":"property-change","id":4,"name":"pause","data":true}\n'), 20);
			});
		});
		await new Promise<void>((resolve) => server.listen(address, resolve));
		try {
			const seen: Array<{ position: number | null; paused: boolean }> = [];
			await new Promise<void>((resolve) => {
				mpvConnection.watch?.(address, (progress) => seen.push({ position: progress.position, paused: progress.paused }), resolve);
			});
			expect(seen).toEqual([
				{ position: 3.2, paused: false },
				{ position: 3.2, paused: true },
			]);
		} finally {
			server.close();
		}
	});
});

test.if(process.platform === "win32")("a short pipe name gets the Windows pipe prefix", async () => {
	const tried: string[] = [];
	const connection = {
		...mpvConnection,
		read: async (address: string) => {
			tried.push(address);
			return null;
		},
	};
	await readConnection(connection, { playerConnectionAddresses: { mpv: "mpvsocket" } });
	await readConnection(connection, { playerConnectionAddresses: { mpv: "\\\\.\\pipe\\own" } });
	expect(tried).toEqual(["\\\\.\\pipe\\mpvsocket", "\\\\.\\pipe\\own"]);
});

describe("Syncplay's mpv", () => {
	let dir = "";
	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), "biyori-test-"));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	test("is found in its per-run temp folder on macOS and Linux", () => {
		expect(syncplayAddresses("linux", dir)).toEqual([]);
		mkdirSync(join(dir, "syncplay-ab12cd"));
		mkdirSync(join(dir, "other-ab12cd"));
		expect(syncplayAddresses("darwin", dir)).toEqual([join(dir, "syncplay-ab12cd", "mpv-socket")]);
		expect(syncplayAddresses("linux", join(dir, "missing"))).toEqual([]);
	});

	test("is found among the Windows pipe names", () => {
		// a plain folder stands in for \\.\pipe\ so the filter runs on every platform
		for (const name of ["syncplay-mpv-123456", "syncplay-other", "mpvsocket"]) {
			writeFileSync(join(dir, name), "");
		}
		expect(syncplayAddresses("win32", `${dir}/`)).toEqual([`${dir}/syncplay-mpv-123456`]);
	});

	test("is used when another mpv answers first with a different file", async () => {
		const progress = (filePath: string | null) => ({ filePath, position: 1, duration: 2, paused: false });
		const spies = [
			spyOn(mpvConnection, "autoAddresses").mockReturnValue(["idle", "other"]),
			spyOn(mpvConnection, "discoverAddresses").mockReturnValue(["stale", "syncplay"]),
			spyOn(mpvConnection, "read").mockImplementation(async (address) => {
				if (address === "stale") {
					return null;
				}
				return progress({ other: "/a/01.mkv", syncplay: "/a/05.mkv" }[address] ?? null);
			}),
		];
		try {
			const media = { player: "mpv", windowId: "1", title: null, filePath: "/a/05.mkv", url: null, foreground: true };
			const settings = { playerConnectionAddresses: {} };
			expect((await readPlayerProgress(media, settings))?.address).toBe("syncplay");
			expect(await readPlayerProgress({ ...media, filePath: "/a/09.mkv" }, settings)).toBeNull();
			// on Auto too, and the idle mpv that answers first is skipped
			expect(await connectedFilePath("mpv", settings)).toBe("/a/01.mkv");
		} finally {
			for (const spy of spies) {
				spy.mockRestore();
			}
		}
	});
});

describe("samePlaybackFile", () => {
	test("matches full paths case-insensitively and relative names by file name", () => {
		expect(samePlaybackFile("D:/Anime/Show/05.mkv", "D:\\Anime\\Show\\05.mkv")).toBe(true);
		expect(samePlaybackFile("05.mkv", "D:\\Anime\\Show\\05.mkv")).toBe(true);
		expect(samePlaybackFile("/a/06.mkv", "/a/05.mkv")).toBe(false);
		expect(samePlaybackFile("/a/05.mkv", null)).toBe(false);
	});
});

import { describe, expect, test } from "bun:test";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { playedPercent, samePlaybackFile } from "./index";
import { mpvConnection, mpvProgressFromLines } from "./mpv";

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
		} finally {
			server.close();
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

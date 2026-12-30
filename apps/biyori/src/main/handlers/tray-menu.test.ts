import { describe, expect, test } from "bun:test";
import { t } from "@biyori/translations/i18n";
import type { SyncSnapshot } from "../sync";
import type { NowPlayingSnapshot } from "../track/types";
import { formatCountdown, type TrayActions, type TrayState, trayMenuTemplate } from "./tray-menu";

const idleSync: SyncSnapshot = { phase: "idle", message: "", processed: null, total: null, lastSuccessAt: null, listRevision: 0 };
const nothing: NowPlayingSnapshot = {
	media: null,
	parsed: null,
	match: null,
	unrecognized: false,
	offList: null,
	similar: [],
	delayRemainingSeconds: 0,
	playback: null,
	pendingConfirm: null,
	waitingForExit: false,
	startedAt: null,
	progressRevision: 0,
	user: { name: "", provider: "anilist" } as NowPlayingSnapshot["user"],
};
const base: TrayState = { nowPlaying: nothing, sync: idleSync, updateReadyVersion: null, recognition: true, sharing: false, isMac: false };
const calls: string[] = [];
const actions = new Proxy({} as TrayActions, { get: (_, key) => (arg?: unknown) => calls.push(arg === undefined ? String(key) : `${String(key)}:${arg}`) });
const labels = (state: TrayState) => trayMenuTemplate(state, actions).map((item) => item.label ?? item.type);

describe("tray menu", () => {
	test("a known title that is not on the list is named, not called unrecognized", () => {
		const media = { player: "mpv", windowId: "1", title: "lwa.mkv", filePath: null, url: null, foreground: true };
		const offList = { id: 14349, title: "Little Witch Academia", coverUrl: "", type: "Movie" };
		expect(labels({ ...base, nowPlaying: { ...nothing, media, unrecognized: true, offList } })[0]).toBe(t("main.playback.notOnList", { title: "Little Witch Academia" }));
		expect(labels({ ...base, nowPlaying: { ...nothing, media, unrecognized: true } })[0]).toBe(t("main.playback.unrecognized", { title: "lwa.mkv" }));
	});

	test("nothing playing: no header, no update row", () => {
		const items = labels(base);
		expect(items[0]).toBe(t("main.tray.show"));
		expect(items).not.toContain(t("main.tray.updateNow"));
		expect(items.some((label) => String(label).startsWith("Restart"))).toBe(false);
	});

	test("waiting for confirmation offers update and skip", () => {
		const state = { ...base, nowPlaying: { ...nothing, pendingConfirm: { animeId: 1, title: "Suikoden", episode: 1 } } };
		const items = trayMenuTemplate(state, actions);
		expect(items[0]).toMatchObject({ label: t("main.tray.nowPlaying", { title: "Suikoden", episode: 1 }), enabled: false });
		calls.length = 0;
		items[1]?.click?.({} as never, undefined, {} as never);
		items[2]?.click?.({} as never, undefined, {} as never);
		expect(calls).toEqual(["confirmUpdate", "skipUpdate"]);
	});

	test("syncing disables the sync row and toggles flip the current value", () => {
		const items = trayMenuTemplate({ ...base, sync: { ...idleSync, phase: "running" } }, actions);
		expect(items.find((item) => item.label === t("main.tray.syncing"))?.enabled).toBe(false);
		calls.length = 0;
		items.find((item) => item.label === t("shell.enableAnimeRecognition"))?.click?.({} as never, undefined, {} as never);
		expect(calls).toEqual(["setRecognition:false"]);
	});

	test("ready update shows its version; quit has the mac shortcut only on mac", () => {
		const items = trayMenuTemplate({ ...base, updateReadyVersion: "0.17.0", isMac: true }, actions);
		expect(items.some((item) => item.label === t("main.tray.restartToUpdate", { version: "0.17.0" }))).toBe(true);
		expect(items.at(-1)).toMatchObject({ label: t("main.tray.quit"), accelerator: "CmdOrCtrl+Q" });
		expect(trayMenuTemplate(base, actions).at(-1)?.accelerator).toBeUndefined();
	});

	test("countdown rounds up and pads seconds", () => {
		expect(formatCountdown(95)).toBe("1:35");
		expect(formatCountdown(0.2)).toBe("0:01");
		expect(formatCountdown(-3)).toBe("0:00");
	});
});

import { t } from "@biyori/translations/i18n";
import { formatDistanceToNowStrict } from "date-fns";
import type { MenuItemConstructorOptions } from "electron";
import type { SyncSnapshot } from "../sync";
import type { NowPlayingSnapshot } from "../track/types";

export type TrayState = {
	nowPlaying: NowPlayingSnapshot;
	sync: SyncSnapshot;
	updateReadyVersion: string | null;
	recognition: boolean;
	sharing: boolean;
	isMac: boolean;
};

export type TrayActions = {
	show: () => void;
	confirmUpdate: () => void;
	skipUpdate: () => void;
	sync: () => void;
	setRecognition: (on: boolean) => void;
	setSharing: (on: boolean) => void;
	installUpdate: () => void;
	openSettings: () => void;
	quit: () => void;
};

/** 95 -> "1:35" */
export function formatCountdown(seconds: number): string {
	const total = Math.max(0, Math.ceil(seconds));
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function nowPlayingItems(
	{ pendingConfirm, match, parsed, media, unrecognized, offList, delayRemainingSeconds }: NowPlayingSnapshot,
	actions: TrayActions,
): MenuItemConstructorOptions[] {
	if (pendingConfirm) {
		return [
			{ label: t("main.tray.nowPlaying", { title: pendingConfirm.title, episode: pendingConfirm.episode }), enabled: false },
			{ label: t("main.tray.updateNow"), click: () => actions.confirmUpdate() },
			{ label: t("main.tray.skipEpisode"), click: () => actions.skipUpdate() },
			{ type: "separator" },
		];
	}
	if (match) {
		const header = parsed?.episode != null ? t("main.tray.nowPlaying", { title: match.title, episode: parsed.episode }) : t("main.playback.nowPlaying", { title: match.title });
		const countdown: MenuItemConstructorOptions[] =
			delayRemainingSeconds > 0 ? [{ label: t("main.tray.updatingIn", { time: formatCountdown(delayRemainingSeconds) }), enabled: false }] : [];
		return [{ label: header, enabled: false }, ...countdown, { type: "separator" }];
	}
	if (unrecognized && media) {
		const label = offList ? t("main.playback.notOnList", { title: offList.title }) : t("main.playback.unrecognized", { title: parsed?.title ?? media.title ?? media.player });
		return [{ label, enabled: false }, { type: "separator" }];
	}
	return [];
}

/** The tray menu for one moment; rows that don't apply (nothing playing, no update ready) are left out. */
export function trayMenuTemplate(state: TrayState, actions: TrayActions): MenuItemConstructorOptions[] {
	const syncing = state.sync.phase === "running";
	const lastSynced: MenuItemConstructorOptions[] =
		!syncing && state.sync.lastSuccessAt
			? [{ label: t("main.tray.lastSynced", { ago: formatDistanceToNowStrict(state.sync.lastSuccessAt, { addSuffix: true }) }), enabled: false }]
			: [];
	const update: MenuItemConstructorOptions[] = state.updateReadyVersion
		? [{ label: t("main.tray.restartToUpdate", { version: state.updateReadyVersion }), click: () => actions.installUpdate() }]
		: [];
	return [
		...nowPlayingItems(state.nowPlaying, actions),
		{ label: t("main.tray.show"), click: () => actions.show() },
		{ label: syncing ? t("main.tray.syncing") : t("shell.synchronizeList"), enabled: !syncing, click: () => actions.sync() },
		...lastSynced,
		{ type: "separator" },
		{ type: "checkbox", label: t("shell.enableAnimeRecognition"), checked: state.recognition, click: () => actions.setRecognition(!state.recognition) },
		{ type: "checkbox", label: t("shell.enableAutoSharing"), checked: state.sharing, click: () => actions.setSharing(!state.sharing) },
		{ type: "separator" },
		...update,
		{ label: t("main.tray.settings"), click: () => actions.openSettings() },
		{ type: "separator" },
		{ label: t("main.tray.quit"), click: () => actions.quit(), ...(state.isMac ? { accelerator: "CmdOrCtrl+Q" } : {}) },
	];
}

import { basename, isAbsolute } from "node:path";
import type { AppSettings } from "../../../lib/schemas/app-settings";
import type { NowPlayingMedia } from "../types";
import { mpvConnection } from "./mpv";

/** What a connected player reports about the file it is playing. */
export type PlayerProgress = {
	filePath: string | null;
	/** seconds; null while the player has no position (file loading, stream) */
	position: number | null;
	duration: number | null;
	paused: boolean;
};

export type PlayerChapter = { title: string; time: number };

/** An open connection to a player that pushes changes and takes commands. */
export type PlayerLink = {
	stop(): void;
	seek(seconds: number): void;
	chapters(): Promise<PlayerChapter[]>;
	setChapters(chapters: PlayerChapter[]): void;
	/** Text over the picture; while it shows, the key named in `hint` jumps to `target`. null removes both. */
	prompt(prompt: { text: string; hint: string; target: number } | null): void;
};

/** A player Biyori can ask for playback progress. Add a player: one file with this shape, one line in PLAYER_CONNECTIONS. */
export type PlayerConnection = {
	id: string;
	/** hana player keys (lower-case process names) this connection serves */
	processes: readonly string[];
	/** addresses tried when the user left the field empty */
	autoAddresses(): string[];
	/** addresses that differ per run, looked up on each read and tried after autoAddresses */
	discoverAddresses?(): string[];
	/** config line the user adds to the player */
	setupLine(): string;
	read(address: string): Promise<PlayerProgress | null>;
	/** optional push channel: players that announce changes skip the poll delay */
	watch?(address: string, onChange: (progress: PlayerProgress) => void, onEnd: () => void): PlayerLink;
};

export const PLAYER_CONNECTIONS: readonly PlayerConnection[] = [mpvConnection];

function addressesFor(connection: PlayerConnection, settings: Pick<AppSettings, "playerConnectionAddresses">): string[] {
	const own = settings.playerConnectionAddresses[connection.id]?.trim();
	if (!own) {
		return [...connection.autoAddresses(), ...(connection.discoverAddresses?.() ?? [])];
	}
	// mpv accepts "input-ipc-server=mpvsocket" and adds the pipe prefix itself; Node would read it as a file
	return [process.platform === "win32" && !own.startsWith("\\\\") ? `\\\\.\\pipe\\${own}` : own];
}

/** First address that answers and is accepted; null when none does. */
export async function readConnection(
	connection: PlayerConnection,
	settings: Pick<AppSettings, "playerConnectionAddresses">,
	accept: (progress: PlayerProgress) => boolean = () => true,
): Promise<{ address: string; progress: PlayerProgress } | null> {
	for (const address of addressesFor(connection, settings)) {
		const progress = await connection.read(address).catch(() => null);
		if (progress && accept(progress)) {
			return { address, progress };
		}
	}
	return null;
}

/** The playing file from the player itself: hana only asks at the usual addresses, not at an own one or one that differs per run. */
export async function connectedFilePath(player: string, settings: Pick<AppSettings, "playerConnectionAddresses">): Promise<string | null> {
	const connection = PLAYER_CONNECTIONS.find((item) => item.processes.includes(player));
	if (!connection) {
		return null;
	}
	// an idle player must not end the search
	const path = (await readConnection(connection, settings, (progress) => progress.filePath != null))?.progress.filePath;
	// a relative path or a stream address says nothing about the folder
	return path && isAbsolute(path) ? path : null;
}

/** mpv may report a relative path ("mpv ep05.mkv"): then only the file name can be compared. */
export function samePlaybackFile(reported: string | null, recognized: string | null): boolean {
	if (!reported || !recognized) {
		return false;
	}
	const norm = (value: string) => value.replaceAll("\\", "/").toLowerCase();
	if (!isAbsolute(reported)) {
		return norm(basename(reported)) === norm(basename(recognized.replaceAll("\\", "/")));
	}
	return norm(reported) === norm(recognized);
}

/** Percent of the file played; null when the player reports no usable duration (loading, streams). */
export function playedPercent(progress: PlayerProgress): number | null {
	if (progress.position == null || progress.duration == null || !(progress.duration > 0)) {
		return null;
	}
	return Math.min(100, Math.max(0, (progress.position / progress.duration) * 100));
}

/** Progress of the recognized file, or null: no connection for this player, no answer, or another file (a second player window owns the pipe). */
export async function readPlayerProgress(
	media: NowPlayingMedia,
	settings: Pick<AppSettings, "playerConnectionAddresses">,
): Promise<{ connection: PlayerConnection; address: string; progress: PlayerProgress } | null> {
	const connection = PLAYER_CONNECTIONS.find((item) => item.processes.includes(media.player));
	if (!connection) {
		return null;
	}
	const hit = await readConnection(connection, settings, (progress) => samePlaybackFile(progress.filePath, media.filePath));
	return hit && { connection, ...hit };
}

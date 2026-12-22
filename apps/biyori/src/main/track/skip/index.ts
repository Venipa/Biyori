import { join } from "node:path";
import { logger } from "@biyori/logger";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { activeSection, type PlaybackSection } from "../../../lib/playback-sections";
import type { AppSettings } from "../../../lib/schemas/app-settings";
import type { DatabaseClient } from "../../db";
import { episodeFile } from "../../db/schema";
import { appDatabaseDir } from "../../lib/app-paths";
import { type PlayerLink, type PlayerProgress, samePlaybackFile } from "../connections";
import { hana } from "../hana-client";
import { findSkipSections, sectionsFromChapters } from "./find";
import { SkipPrompt } from "./prompt";
import { SkipStore } from "./store";

type SkipSettings = Pick<AppSettings, "skipSections" | "skipMode" | "skipOpenings" | "skipEndings">;
type Playing = {
	path: string;
	animeId: number | null;
	title: string;
	link: PlayerLink;
	files: string[];
	phase: "reading" | "ready" | "unsupported";
	sections: PlaybackSection[];
	progress: PlayerProgress;
	prompt: SkipPrompt;
};

const NONE: PlaybackSection[] = [];
let playing: Playing | null = null;
let store: SkipStore | null = null;
/** one file is read at a time, also when the episode changes meanwhile */
let queue: Promise<unknown> = Promise.resolve();

function skipStore(): SkipStore {
	if (!store) {
		const sqlite = new Database(join(appDatabaseDir(), "skip.db"));
		sqlite.pragma("journal_mode = WAL");
		sqlite.pragma("synchronous = NORMAL");
		store = new SkipStore(sqlite);
	}
	return store;
}

export function stopSkipping(): void {
	if (playing) {
		playing.prompt.hide();
		playing = null;
	}
}

/** Follows the playing file: finds its sections once, then `stepSkipping` acts on them. `onFound` runs when the sections are known. */
export function followForSkipping(
	db: DatabaseClient,
	file: { path: string | null; animeId: number | null; title: string; episode: number | null; link: PlayerLink | null; progress: PlayerProgress | null },
	settings: SkipSettings,
	onFound: () => void,
): void {
	const { path, animeId, title, episode, link, progress } = file;
	if (!settings.skipSections || !path || !link || progress?.position == null || !progress.duration) {
		stopSkipping();
		return;
	}
	if (playing?.path === path && playing.animeId === animeId && playing.link === link) {
		return;
	}
	stopSkipping();
	const entry: Playing = { path, animeId, title, link, files: [], phase: "reading", sections: NONE, progress, prompt: new SkipPrompt(link) };
	playing = entry;
	void findSections(db, entry, episode ?? 0, progress.duration)
		.catch((error) => {
			// drive gone, file locked: tried again when the file is opened the next time
			entry.phase = "unsupported";
			logger.warn("finding the opening failed", error);
		})
		.finally(() => {
			if (playing === entry) {
				onFound();
			}
		});
}

async function findSections(db: DatabaseClient, entry: Playing, episode: number, duration: number): Promise<void> {
	const rows =
		entry.animeId == null ? [] : await db.select({ path: episodeFile.path, episode: episodeFile.episode }).from(episodeFile).where(eq(episodeFile.animeId, entry.animeId));
	// another release of this episode matches from start to end and says nothing about the opening
	const others = new Set(rows.filter((row) => row.episode !== episode).map((row) => row.path));
	rows.sort((a, b) => Math.abs(a.episode - episode) - Math.abs(b.episode - episode));
	entry.files = [...new Set(rows.map((row) => row.path))];
	const chapters = await entry.link.chapters();
	let found = sectionsFromChapters(chapters, duration);
	if (!found) {
		const work = queue.then(() =>
			playing === entry
				? findSkipSections({
						path: entry.path,
						others: entry.files.filter((path) => others.has(path) && !samePlaybackFile(path, entry.path)),
						store: skipStore(),
						hana,
						stopped: () => playing !== entry,
					})
				: null,
		);
		queue = work.catch(() => {});
		found = await work;
	}
	entry.phase = found ? "ready" : "unsupported";
	const kinds = ["opening", "ending"] as const;
	entry.sections = kinds.flatMap((kind) => (found?.[kind] ? [{ kind, ...found[kind] }] : []));
	if (chapters.length === 0 && entry.sections.length > 0 && playing === entry) {
		const marks = entry.sections.flatMap(({ kind, start, end }) => [
			{ title: kind === "opening" ? "Opening" : "Ending", time: start },
			...(end < duration - 1 ? [{ title: "Episode", time: end }] : []),
		]);
		entry.link.setChapters([...(marks[0].time > 0 ? [{ title: "Episode", time: 0 }] : []), ...marks]);
	}
}

/** Shows or removes the prompt, or skips, for the position the player just reported. */
export function stepSkipping(progress: PlayerProgress, settings: SkipSettings): void {
	const entry = playing;
	if (!entry) {
		return;
	}
	if (!settings.skipSections || !samePlaybackFile(progress.filePath, entry.path)) {
		stopSkipping();
		return;
	}
	entry.progress = progress;
	const wanted = entry.sections.filter(({ kind }) => (kind === "opening" ? settings.skipOpenings : settings.skipEndings));
	entry.prompt.step(activeSection(wanted, progress.position), settings.skipMode);
}

/** Sections of the playing file for the playback bars; the same array until they change. */
export function playbackSections(path: string | null): PlaybackSection[] {
	return playing && playing.path === path ? playing.sections : NONE;
}

/** The "Skip opening" button in Biyori. */
export function skipCurrentSection(): void {
	const section = playing && activeSection(playing.sections, playing.progress.position);
	if (playing && section) {
		playing.prompt.skip(section);
	}
}

export type SkipStatus = { title: string; phase: Playing["phase"]; found: PlaybackSection["kind"][]; read: number; total: number };

/** What the settings page says about the playing episode; null while nothing plays in a connected player. */
export function skipStatus(): SkipStatus | null {
	if (!playing) {
		return null;
	}
	const { title, phase, sections, files } = playing;
	return { title, phase, found: sections.map(({ kind }) => kind), read: skipStore().countRead(files), total: files.length };
}

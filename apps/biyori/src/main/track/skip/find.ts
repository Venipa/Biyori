import type { PlayerChapter } from "../connections";
import type { Hana, SkipSection } from "../hana-client";
import { fileKey, type SkipSections, type SkipStore } from "./store";

/** Episodes compared with at most; more only cost time when a show has no opening. */
const MOST_COMPARED = 4;
/** Episodes looked at to find those. */
const NEAREST = 8;
/** seconds a chapter may last to be an opening or ending */
const SECTION_LENGTH = { min: 40, max: 160 };

const complete = ({ opening, ending }: SkipSections) => opening != null && ending != null;

/** Openings and endings the file names itself. "Intro" and "Credits" count only when nothing is named more clearly: some releases call the cold open "Intro". */
export function sectionsFromChapters(chapters: readonly PlayerChapter[], duration: number): SkipSections | null {
	const spans = chapters
		.map((chapter, index) => ({ title: chapter.title.trim(), start: chapter.time, end: chapters[index + 1]?.time ?? duration }))
		.filter(({ start, end }) => end - start >= SECTION_LENGTH.min && end - start <= SECTION_LENGTH.max);
	const named = (...patterns: RegExp[]): SkipSection | null => {
		for (const pattern of patterns) {
			const span = spans.find(({ title }) => pattern.test(title));
			if (span) {
				return { start: span.start, end: span.end };
			}
		}
		return null;
	};
	const sections = {
		opening: named(/^(op(ening)?)(\W|\d|$)/i, /^intro(\W|$)/i),
		ending: named(/^(ed|ending)(\W|\d|$)/i, /^((end )?credits|outro)(\W|$)/i),
	};
	return sections.opening || sections.ending ? sections : null;
}

export type FindOptions = {
	path: string;
	/** other episodes of the show, nearest first */
	others: readonly string[];
	store: SkipStore;
	hana: Pick<Hana, "episodeSound" | "findSections">;
	/** true once the result is no longer wanted: no further file is read */
	stopped: () => boolean;
};

/** The file's opening and ending, from the database or by comparing its sound; null when its sound can't be read. */
export async function findSkipSections({ path, others, store, hana, stopped }: FindOptions): Promise<SkipSections | null> {
	const read = async (file: string, key: string): Promise<Buffer | null> => {
		const sound = await hana.episodeSound(file);
		store.saveSound(key, file, sound);
		return sound;
	};
	const key = await fileKey(path);
	const saved = store.sections(key);
	if (complete(saved.sections)) {
		return saved.sections;
	}
	const known = store.sound(key);
	const own = known === undefined ? await read(path, key) : known;
	if (!own) {
		return null;
	}

	const sounds: Buffer[] = [];
	const unread: Array<{ file: string; key: string }> = [];
	for (const file of others.slice(0, NEAREST)) {
		// a file that was deleted since the last library scan is no reason to give up
		const otherKey = await fileKey(file).catch(() => null);
		const sound = otherKey == null || otherKey === key ? null : store.sound(otherKey);
		if (sound && sounds.length < MOST_COMPARED) {
			sounds.push(sound);
		} else if (sound === undefined && otherKey != null) {
			unread.push({ file, key: otherKey });
		}
	}

	let { sections, compared } = saved;
	const compare = async () => {
		const found = await hana.findSections(own, sounds);
		sections = { opening: found.opening ?? null, ending: found.ending ?? null };
		compared = sounds.length;
		store.saveSections(key, sections, compared);
	};
	if (sounds.length > compared) {
		await compare();
	}
	for (const other of unread) {
		if (complete(sections) || Math.max(sounds.length, compared) >= MOST_COMPARED || stopped()) {
			break;
		}
		const sound = await read(other.file, other.key).catch(() => null);
		if (sound) {
			sounds.push(sound);
			await compare();
		}
	}
	return sections;
}

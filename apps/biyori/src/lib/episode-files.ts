import { isPathInsideFolder, normalizeFolderPath } from "./folder-path";

const SPECIAL = /(?:^|[^a-z0-9])S0+E\d|[\\/](?:specials?|extras?|sp|season 0+)[\\/]/i;

/**
 * An anime's files by episode. One episode can have several: a second copy, or a special numbered like it ("S00E01" next to "S01E01").
 * The regular episode comes first, then the copy in the anime's own folder.
 */
export function sortEpisodeFiles<T extends { path: string; episode: number }>(files: readonly T[], folder: string): T[] {
	const rank = (path: string) => (SPECIAL.test(path) ? 2 : 0) + (folder && isPathInsideFolder(path, folder) ? 0 : 1);
	return files
		.map((file) => ({ file, rank: rank(file.path) }))
		.sort((a, b) => a.file.episode - b.file.episode || a.rank - b.rank || a.file.path.localeCompare(b.file.path))
		.map((entry) => entry.file);
}

function parentFolder(path: string): string {
	return path.replace(/[\\/][^\\/]*$/, "");
}

/** The folder to show and open for an anime. Movies, and titles filled by a rule or a hand match, have files but never save a folder. */
export function shownFolder(saved: string, files: readonly { path: string }[]): string {
	const paths = files.map((file) => file.path);
	return saved.trim() || (betterSeriesFolder("", paths) ?? "");
}

/** Without a folder, or saved with a specials folder. */
export function mayImproveSeriesFolder(current: string): boolean {
	const saved = normalizeFolderPath(current);
	return !saved || SPECIAL.test(`${saved}/`);
}

/**
 * The folder to save for an anime, or null to leave `current`. A scan finds files in no fixed order, so the first one can be a special:
 * the folder with the most regular episodes wins, and a saved specials folder gives way to it. Any other saved folder stays.
 */
export function betterSeriesFolder(current: string, paths: readonly string[]): string | null {
	if (!mayImproveSeriesFolder(current)) {
		return null;
	}
	const saved = normalizeFolderPath(current);
	const regular = paths.filter((path) => !SPECIAL.test(path));
	const counts = new Map<string, number>();
	for (const path of regular.length > 0 || saved ? regular : paths) {
		counts.set(parentFolder(path), (counts.get(parentFolder(path)) ?? 0) + 1);
	}
	const [best] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
	return best?.[0] ?? null;
}

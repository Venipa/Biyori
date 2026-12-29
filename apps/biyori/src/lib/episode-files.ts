import { isPathInsideFolder } from "./folder-path";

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

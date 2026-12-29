import { z } from "zod";
import { foldPath, isPathInsideFolder, sameFolderPath } from "./folder-path";

/** Files the user matched by hand. They win over the scanner and over folder rules, and every rescan keeps them. */
export const fileMatchesSchema = z.array(z.object({ path: z.string().min(1), animeId: z.number().int().positive(), episode: z.number().int().min(0) }));

export type FileMatch = z.infer<typeof fileMatchesSchema>[number];

export function findFileMatch(matches: readonly FileMatch[], path: string): FileMatch | null {
	return matches.find((match) => sameFolderPath(match.path, path)) ?? null;
}

/** Checks many paths against the same matches; comparing each pair took a second for 11,000 files and 180 matches. */
export function inFileMatches(matches: readonly { path: string }[]): (path: string) => boolean {
	const paths = new Set(matches.map((match) => foldPath(match.path)));
	return (path) => paths.size > 0 && paths.has(foldPath(path));
}

/** Hand matches under the scanned roots, without the ones inside ignored folders. */
export function fileMatchesUnder(matches: readonly FileMatch[], roots: readonly string[], ignored: readonly string[]): FileMatch[] {
	const inside = (path: string, folders: readonly string[]) => folders.some((folder) => isPathInsideFolder(path, folder));
	return matches.filter((match) => inside(match.path, roots) && !inside(match.path, ignored));
}

/** Replaces whatever the scanner found for a file with its hand match, and adds the files it found nothing for. */
export function withFileMatches<T extends { path: string }>(hits: readonly T[], byHand: readonly T[]): T[] {
	const matched = inFileMatches(byHand);
	return [...hits.filter((hit) => !matched(hit.path)), ...byHand];
}

/** The number in the file name if the anime has such an episode. A movie's "2" in "Patlabor 2" or a year is not one. */
export function fileMatchEpisode(parsed: number | null, episodes: number): number {
	if (parsed == null || parsed < 1 || (episodes > 0 && parsed > episodes)) {
		return 1;
	}
	return parsed;
}

/** Folder and file names carry release tags; the search does better without them. */
export function releaseSearchText(name: string): string {
	return name
		.replace(/\[[^\]]*\]|\([^)]*\)/g, " ")
		.replace(/[._]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** A file name also has its extension and, in scene names, the year and everything after it. */
export function fileSearchText(name: string): string {
	const base = name.replace(/\.[a-z0-9]{2,4}$/i, "");
	const text = releaseSearchText(base)
		.replace(/(?<=\S)\s(?:(?:19|20)\d\d|\d{3,4}[pi])(?=\s|$).*$/i, "")
		.replace(/[\s-]+$/, "")
		.replace(/^[\s-]+/, "");
	return text || base;
}

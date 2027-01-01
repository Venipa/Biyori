import { findFileMatch } from "../../lib/file-matches";
import type { DatabaseClient } from "../db";
import { readFileMatches } from "./file-matches";
import { storedEpisode } from "./library-rows";

/**
 * What the library already knows about a file: the match set by hand, else what the last scan stored. Playback takes it as it is.
 * The scan compares a file with its neighbours and applies the folder rules, so it can be right where the name alone misleads.
 * Null for a file outside the library and for one that holds several episodes.
 */
export function knownFile(db: DatabaseClient, path: string): { animeId: number; episode: number } | null {
	return findFileMatch(readFileMatches(db), path) ?? storedEpisode(db, path);
}

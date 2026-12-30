import { stat } from "node:fs/promises";
import { eq, inArray } from "drizzle-orm";
import { type FileMatch, fileMatchesSchema, fileMatchesUnder, withFileMatches } from "../../lib/file-matches";
import { sameFolderPath } from "../../lib/folder-path";
import type { DatabaseClient } from "../db";
import { anime, appSetting } from "../db/schema";
import { hana, type ScanHit } from "./hana-client";

// in the service's own database: anime ids of one service mean nothing in another
const KEY = "library_file_matches";

export function readFileMatches(db: Pick<DatabaseClient, "select">): FileMatch[] {
	const row = db.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, KEY)).get();
	if (!row) {
		return [];
	}
	try {
		return fileMatchesSchema.parse(JSON.parse(row.value));
	} catch {
		return [];
	}
}

function writeFileMatches(db: DatabaseClient, matches: FileMatch[]): void {
	const value = JSON.stringify(matches);
	db.insert(appSetting).values({ key: KEY, value }).onConflictDoUpdate({ target: appSetting.key, set: { value } }).run();
}

export function removeFileMatch(db: DatabaseClient, path: string): void {
	writeFileMatches(
		db,
		readFileMatches(db).filter((match) => !sameFolderPath(match.path, path)),
	);
}

/** All of them in one write: the whole list is read and stored again each time. */
export function saveFileMatches(db: DatabaseClient, added: readonly FileMatch[]): void {
	writeFileMatches(db, withFileMatches(readFileMatches(db), added));
}

/** Scan hits for the hand-matched files that still exist under the scanned roots. */
export async function fileMatchHits(db: DatabaseClient, roots: readonly string[], ignored: readonly string[]): Promise<ScanHit[]> {
	const matches = fileMatchesUnder(readFileMatches(db), roots, ignored);
	if (matches.length === 0) {
		return [];
	}
	// a missing anime row would fail the episode_file foreign key and abort the whole scan
	const known = new Set(
		db
			.select({ id: anime.id })
			.from(anime)
			.where(inArray(anime.id, [...new Set(matches.map((match) => match.animeId))]))
			.all()
			.map((row) => row.id),
	);
	const hits = await Promise.all(
		matches
			.filter((match) => known.has(match.animeId))
			.map(async (match): Promise<ScanHit | null> => {
				const info = await stat(match.path).catch(() => null);
				if (!info?.isFile()) {
					return null;
				}
				const parsed = await hana.parse({ input: match.path, path: true }).catch(() => null);
				return { ...match, size: info.size, group: parsed?.group ?? "", resolution: parsed?.videoResolution ?? "" };
			}),
	);
	return hits.filter((hit) => hit != null);
}

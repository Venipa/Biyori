import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { nextPlayedEpisode } from "../../shared/episode-window";
import type { DatabaseClient } from "../db";
import { anime, episodeFile, listEntry } from "../db/schema";
import type { ScanHit } from "./hana-client";

type Tx = Parameters<Parameters<DatabaseClient["transaction"]>[0]>[0];

const INSERT_CHUNK = 80;
const KEEP_CHUNK = 400;

export function filesUnderRootSql(root: string) {
	// sqlite lower() folds ASCII only, so fold the same way here; escape LIKE wildcards in the folder name
	const folder = root
		.replaceAll("\\", "/")
		.replace(/[A-Z]/g, (c) => c.toLowerCase())
		.replace(/\/+$/, "");
	const like = `${folder.replace(/[\\%_]/g, "\\$&")}/%`;
	return sql`(lower(replace(${episodeFile.path}, char(92), '/')) = ${folder} or lower(replace(${episodeFile.path}, char(92), '/')) like ${like} escape '\\')`;
}

export function filesUnderAnyRootSql(roots: string[]) {
	return sql.join(
		roots.map((root) => filesUnderRootSql(root)),
		sql` or `,
	);
}

/** What the last scan stored for a file. The scan compares a file with its neighbours, so it can know a number the name alone does not give. */
export function storedEpisode(db: DatabaseClient, path: string): { animeId: number; episode: number } | null {
	const [row, ...others] = db.select({ animeId: episodeFile.animeId, episode: episodeFile.episode }).from(episodeFile).where(filesUnderRootSql(path)).limit(2).all();
	return row && others.length === 0 ? row : null;
}

/** A folder assigned by hand replaces the anime's other files, except the ones `keep` holds on to. Rows under `path` go too: the caller rescans it. */
export function dropRowsForNewFolder(tx: Tx, animeId: number, path: string, keep: (path: string) => boolean): void {
	tx.delete(episodeFile).where(filesUnderRootSql(path)).run();
	const others = tx.select({ id: episodeFile.id, path: episodeFile.path }).from(episodeFile).where(eq(episodeFile.animeId, animeId)).all();
	const dropped = others.filter((row) => !keep(row.path)).map((row) => row.id);
	for (let index = 0; index < dropped.length; index += KEEP_CHUNK) {
		tx.delete(episodeFile)
			.where(inArray(episodeFile.id, dropped.slice(index, index + KEEP_CHUNK)))
			.run();
	}
}

/** The episode after `afterEpisode`, else after the saved progress; read from the DB because a window's copy can predate the last sync. */
export async function pickNextEpisode(database: DatabaseClient, animeId: number, afterEpisode?: number): Promise<{ episode: number; title: string | undefined }> {
	const rows = await database
		.select({ episodes: anime.episodes, title: anime.title, watched: listEntry.episodesWatched })
		.from(anime)
		.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
		.where(eq(anime.id, animeId))
		.limit(1);
	const row = rows[0];
	return { episode: nextPlayedEpisode(afterEpisode ?? row?.watched ?? 0, row?.episodes ?? 0), title: row?.title };
}

/** Writes a scan's episode rows (one per path and episode) and drops the rows under the scanned roots it no longer found.
 * Returns the changes made to the temp keep table, so the caller can tell real edits from scratch work. */
export function writeScanRows(tx: Tx, scannedRoots: string[], matched: ScanHit[], totalChanges: () => number): number {
	let scratch = 0;
	for (let index = 0; index < matched.length; index += INSERT_CHUNK) {
		const chunk = matched.slice(index, index + INSERT_CHUNK);
		tx.insert(episodeFile)
			.values(
				chunk.map((hit) => ({
					id: randomUUID(),
					animeId: hit.animeId,
					episode: hit.episode,
					path: hit.path,
					size: hit.size,
					releaseGroup: hit.group,
					resolution: hit.resolution,
					createdAt: new Date().toISOString(),
				})),
			)
			.onConflictDoUpdate({
				target: [episodeFile.path, episodeFile.episode],
				set: {
					animeId: sql`excluded.anime_id`,
					size: sql`excluded.size`,
					releaseGroup: sql`excluded.release_group`,
					resolution: sql`excluded.resolution`,
				},
				// rows from before release_group existed fill in on the next scan
				setWhere: sql`${episodeFile.animeId} is not excluded.anime_id or ${episodeFile.size} is not excluded.size or ${episodeFile.releaseGroup} is not excluded.release_group or ${episodeFile.resolution} is not excluded.resolution`,
			})
			.run();
	}
	if (scannedRoots.length > 0) {
		const scratchBefore = totalChanges();
		// keyed by path and episode: a file renamed from "05" to "05-06" must lose its old episode row
		tx.run(sql`create temp table if not exists scan_keep_episode (path text not null, episode integer not null, primary key (path, episode))`);
		tx.run(sql`delete from scan_keep_episode`);
		for (let index = 0; index < matched.length; index += KEEP_CHUNK) {
			const chunk = matched.slice(index, index + KEEP_CHUNK);
			tx.run(
				sql`insert or ignore into scan_keep_episode (path, episode) values ${sql.join(
					chunk.map((hit) => sql`(${hit.path}, ${hit.episode})`),
					sql`, `,
				)}`,
			);
		}
		scratch += totalChanges() - scratchBefore;
		// first the rows the scan did not find, usually a few: checking all of them against hundreds of folders took two seconds
		const notFound = tx
			.select({ id: episodeFile.id })
			.from(episodeFile)
			.where(sql`not exists (select 1 from scan_keep_episode keep where keep.path = ${episodeFile.path} and keep.episode = ${episodeFile.episode})`)
			.all()
			.map((row) => row.id);
		for (let index = 0; index < notFound.length; index += KEEP_CHUNK) {
			tx.delete(episodeFile)
				.where(and(inArray(episodeFile.id, notFound.slice(index, index + KEEP_CHUNK)), sql`(${filesUnderAnyRootSql(scannedRoots)})`))
				.run();
		}
	}
	return scratch;
}

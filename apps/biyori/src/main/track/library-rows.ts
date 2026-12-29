import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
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

/** The episode after `afterEpisode`, else after the saved progress; read from the DB because a window's copy can predate the last sync. */
export async function pickNextEpisode(database: DatabaseClient, animeId: number, afterEpisode?: number): Promise<{ episode: number; title: string | undefined }> {
	const rows = await database
		.select({ episodes: anime.episodes, title: anime.title, watched: listEntry.episodesWatched })
		.from(anime)
		.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
		.where(eq(anime.id, animeId))
		.limit(1);
	const total = rows[0]?.episodes ?? 0;
	const next = (afterEpisode ?? rows[0]?.watched ?? 0) + 1;
	// past the last episode it starts over
	return { episode: next < 1 || (total > 0 && next > total) ? 1 : next, title: rows[0]?.title };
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
		tx.delete(episodeFile)
			.where(
				sql`(${filesUnderAnyRootSql(scannedRoots)}) and not exists (select 1 from scan_keep_episode keep where keep.path = ${episodeFile.path} and keep.episode = ${episodeFile.episode})`,
			)
			.run();
	}
	return scratch;
}

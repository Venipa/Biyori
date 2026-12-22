import { createHash } from "node:crypto";
import { open } from "node:fs/promises";
import type { SkipSection } from "../hana-client";

export type SkipSections = { opening: SkipSection | null; ending: SkipSection | null };
export const NO_SECTIONS: SkipSections = { opening: null, ending: null };

/** The part of better-sqlite3 used here; tests pass bun:sqlite. */
export type SkipDatabase = {
	exec(sql: string): unknown;
	prepare(sql: string): { get(...params: unknown[]): unknown; run(...params: unknown[]): unknown; all(...params: unknown[]): unknown[] };
};

type Row = { sound: Uint8Array | null; opening_start: number | null; opening_end: number | null; ending_start: number | null; ending_end: number | null; compared: number };

/** Openings and endings per file, shared by all list services: they belong to the file, not to an account. */
export class SkipStore {
	constructor(private readonly db: SkipDatabase) {
		db.exec(`CREATE TABLE IF NOT EXISTS episode_sound (
			key TEXT PRIMARY KEY,
			path TEXT NOT NULL,
			sound BLOB,
			opening_start REAL, opening_end REAL,
			ending_start REAL, ending_end REAL,
			compared INTEGER NOT NULL DEFAULT 0
		)`);
		db.exec("CREATE INDEX IF NOT EXISTS episode_sound_path_idx ON episode_sound (path)");
	}

	/** undefined: never read; null: read before, but its sound can't be used (no MKV with AAC). */
	sound(key: string): Buffer | null | undefined {
		const row = this.db.prepare("SELECT sound FROM episode_sound WHERE key = ?").get(key) as Pick<Row, "sound"> | undefined | null;
		return row ? row.sound && Buffer.from(row.sound) : undefined;
	}

	saveSound(key: string, path: string, sound: Buffer | null): void {
		this.db
			.prepare("INSERT INTO episode_sound (key, path, sound) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET path = excluded.path, sound = excluded.sound")
			.run(key, path, sound);
	}

	/** `compared`: with how many other episodes; 0 = not yet. */
	sections(key: string): { sections: SkipSections; compared: number } {
		const row = this.db.prepare("SELECT * FROM episode_sound WHERE key = ?").get(key) as Row | undefined | null;
		const section = (start: number | null, end: number | null) => (start != null && end != null ? { start, end } : null);
		return row
			? { sections: { opening: section(row.opening_start, row.opening_end), ending: section(row.ending_start, row.ending_end) }, compared: row.compared }
			: { sections: NO_SECTIONS, compared: 0 };
	}

	saveSections(key: string, { opening, ending }: SkipSections, compared: number): void {
		this.db
			.prepare("UPDATE episode_sound SET opening_start = ?, opening_end = ?, ending_start = ?, ending_end = ?, compared = ? WHERE key = ?")
			.run(opening?.start ?? null, opening?.end ?? null, ending?.start ?? null, ending?.end ?? null, compared, key);
	}

	/** How many of these files were read. */
	countRead(paths: readonly string[]): number {
		const row = this.db.prepare("SELECT count(DISTINCT path) AS count FROM episode_sound WHERE path IN (SELECT value FROM json_each(?))").get(JSON.stringify(paths)) as {
			count: number;
		};
		return row.count;
	}
}

/** Size and a checksum of the first 64 KB: a renamed or moved file keeps its key. */
export async function fileKey(path: string): Promise<string> {
	const handle = await open(path, "r");
	try {
		const { size } = await handle.stat();
		const start = Buffer.alloc(65_536);
		const { bytesRead } = await handle.read(start, 0, start.length, 0);
		return `${size}-${createHash("sha256").update(start.subarray(0, bytesRead)).digest("hex").slice(0, 32)}`;
	} finally {
		await handle.close();
	}
}

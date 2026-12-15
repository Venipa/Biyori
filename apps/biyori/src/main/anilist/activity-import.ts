import { and, eq, or } from "drizzle-orm";
import { formatHistoryStamp, parseHistoryStamp } from "../../lib/history-stamp";
import type { DatabaseClient } from "../db";
import { appSetting, history } from "../db/schema";

/** Where the import stands for one account: the full pass walks back in time, later runs only look forward. */
export type ImportCursor = {
	/** newest activity time seen (unix seconds); later runs start here */
	newestCreatedAt: number;
	/** the full pass continues below this time after a restart (null = from the newest) */
	resumeBefore: number | null;
	fullDone: boolean;
	/** "recent": started at last week (the default); "full": the user asked for everything */
	scope?: "recent" | "full";
};

export type ActivityItem = {
	id: number;
	status: string;
	progress: string | null;
	createdAt: number;
	media: { id: number; title: string } | null;
};

/** rawCount: rows AniList returned before unreadable ones were dropped; only an empty raw page ends the walk */
export type ActivityPage = { items: ActivityItem[]; rawCount: number; hasNextPage: boolean };

export type ImportDeps = {
	db: DatabaseClient;
	account: string;
	/** AniList's activity merge window in minutes: merged episodes keep the activity's first time */
	mergeMinutes: number;
	fetchPage(args: { page: number; createdAtGreater?: number; createdAtLesser?: number }): Promise<ActivityPage>;
	/** waits for the rate limit and an empty sync queue before each request */
	waitTurn(): Promise<void>;
	onProgress?(imported: number): void;
	/** the full walk reached this activity time (unix seconds) */
	onReached?(at: number): void;
	signal?: AbortSignal;
};

const DAY_S = 24 * 60 * 60;
const MIN_LOOKBACK_S = 15 * 60;
const RECENT_S = 7 * DAY_S;
// a corrupt range like "1 - 99999" must not write a row per number
const MAX_RANGE = 2000;
// AniList refuses page * perPage > 5000 (perPage 50): deeper walks restart at page 1 below the oldest item seen
export const MAX_PAGE = 100;

export function importCursorKey(account: string): string {
	return `anilistActivityImport.${account}`;
}

export function readImportCursor(db: DatabaseClient, account: string): ImportCursor | null {
	const raw = db
		.select({ value: appSetting.value })
		.from(appSetting)
		.where(eq(appSetting.key, importCursorKey(account)))
		.get()?.value;
	if (!raw) {
		return null;
	}
	try {
		return JSON.parse(raw) as ImportCursor;
	} catch {
		return null;
	}
}

function writeImportCursor(db: DatabaseClient, account: string, cursor: ImportCursor): void {
	const value = JSON.stringify(cursor);
	db.insert(appSetting)
		.values({ key: importCursorKey(account), value })
		.onConflictDoUpdate({ target: appSetting.key, set: { value } })
		.run();
}

/** The user asked for the whole history: walk back from the newest activity; ids keep the overlap harmless. */
export function requestFullHistory(db: DatabaseClient, account: string, now = Date.now()): void {
	const current = readImportCursor(db, account);
	writeImportCursor(db, account, { newestCreatedAt: current?.newestCreatedAt || Math.floor(now / 1000), resumeBefore: null, fullDone: false, scope: "full" });
}

export function clearImportCursor(db: DatabaseClient, account: string): void {
	db.delete(appSetting)
		.where(eq(appSetting.key, importCursorKey(account)))
		.run();
}

/** "5" -> [5], "1 - 12" -> 1..12; anything else -> []. */
export function parseProgress(progress: string | null): number[] {
	const match = progress?.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
	if (!match) {
		return [];
	}
	const from = Number(match[1]);
	const to = match[2] ? Number(match[2]) : from;
	if (from <= 0 || to < from || to - from >= MAX_RANGE) {
		return [];
	}
	return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

/**
 * Copies AniList "watched episode" activity into local history as kind "history" rows.
 * Never touches the sync queue: these rows describe what AniList already has.
 */
export async function importAniListActivity(deps: ImportDeps): Promise<{ imported: number }> {
	const { db, account } = deps;
	// what this account already logged, so the tracker's own rows are not doubled (±1 day)
	const known = new Map<string, number[]>();
	const remember = (animeId: number, episode: number, at: number) => {
		const key = `${animeId}|${episode}`;
		known.set(key, [...(known.get(key) ?? []), at]);
	};
	const local = db
		.select({ animeId: history.animeId, episode: history.episode, lastModified: history.lastModified })
		.from(history)
		.where(and(eq(history.kind, "history"), or(eq(history.account, account), eq(history.account, ""))))
		.all();
	for (const row of local) {
		const at = parseHistoryStamp(row.lastModified) / 1000;
		if (Number.isFinite(at)) {
			remember(row.animeId, row.episode, at);
		}
	}

	let imported = 0;
	const store = (items: ActivityItem[]) => {
		const rows: (typeof history.$inferInsert)[] = [];
		for (const item of items) {
			if (!item.media || !item.status.includes("episode")) {
				continue;
			}
			for (const episode of parseProgress(item.progress)) {
				const near = known.get(`${item.media.id}|${episode}`)?.some((at) => Math.abs(at - item.createdAt) <= DAY_S);
				if (near) {
					continue;
				}
				remember(item.media.id, episode, item.createdAt);
				rows.push({
					id: `anilist-activity:${item.id}:${episode}`,
					animeId: item.media.id,
					title: item.media.title,
					episode,
					lastModified: formatHistoryStamp(item.createdAt * 1000),
					kind: "history",
					advanced: 1,
					changes: "{}",
					account,
				});
			}
		}
		if (rows.length > 0) {
			const result = db.insert(history).values(rows).onConflictDoNothing().run() as { changes?: number };
			imported += result.changes ?? rows.length;
			deps.onProgress?.(imported);
		}
	};

	const runStartedAt = Math.floor(Date.now() / 1000);
	// without a choice the import starts at last week; the full history is opt-in (requestFullHistory)
	let cursor = readImportCursor(db, account) ?? { newestCreatedAt: runStartedAt - RECENT_S, resumeBefore: null, fullDone: true, scope: "recent" as const };
	const walk = async (start: { createdAtGreater?: number; createdAtLesser?: number }, onPage: (page: ActivityPage) => void) => {
		let filter = start;
		let oldest = Number.POSITIVE_INFINITY;
		for (let page = 1; ; page += 1) {
			if (page > MAX_PAGE) {
				// +1: createdAt_lesser is strict; the overlap is harmless (row ids)
				filter = { ...filter, createdAtLesser: oldest + 1 };
				page = 1;
			}
			await deps.waitTurn();
			// the wait can last minutes; a stop during it must not fetch
			if (deps.signal?.aborted) {
				return false;
			}
			const result = await deps.fetchPage({ page, ...filter });
			// a stop while the request ran: a newer run owns the cursor now
			if (deps.signal?.aborted) {
				return false;
			}
			store(result.items);
			for (const item of result.items) {
				oldest = Math.min(oldest, item.createdAt);
			}
			onPage(result);
			if (!result.hasNextPage || result.rawCount === 0) {
				return true;
			}
		}
	};

	if (!cursor.fullDone) {
		// newest first; the cursor moves after every page so a restart resumes instead of starting over
		const filter = cursor.resumeBefore ? { createdAtLesser: cursor.resumeBefore } : {};
		if (cursor.resumeBefore) {
			deps.onReached?.(cursor.resumeBefore);
		}
		let state: ImportCursor = cursor;
		const finished = await walk(filter, (page) => {
			const times = page.items.map((item) => item.createdAt);
			if (times.length === 0) {
				return;
			}
			// +1: createdAt_lesser is strict, and items sharing the oldest second may sit on the next page
			state = { ...state, newestCreatedAt: Math.max(state.newestCreatedAt, ...times), resumeBefore: Math.min(...times) + 1 };
			writeImportCursor(db, account, state);
			deps.onReached?.(Math.min(...times));
		});
		if (!finished) {
			return { imported };
		}
		// an account without activity still needs a start point for later runs
		cursor = { ...state, newestCreatedAt: state.newestCreatedAt || runStartedAt, resumeBefore: null, fullDone: true };
		writeImportCursor(db, account, cursor);
	}

	// merged activity keeps its first time, so look back at least one merge window
	const lookback = Math.max(MIN_LOOKBACK_S, deps.mergeMinutes * 60);
	let newest = cursor.newestCreatedAt;
	const finished = await walk({ createdAtGreater: Math.max(0, cursor.newestCreatedAt - lookback) }, (page) => {
		newest = Math.max(newest, ...page.items.map((item) => item.createdAt));
	});
	if (finished) {
		writeImportCursor(db, account, { ...cursor, newestCreatedAt: newest });
	}
	return { imported };
}

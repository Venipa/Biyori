import { setTimeout as sleep } from "node:timers/promises";
import { logger } from "@biyori/logger";
import { t } from "@biyori/translations/i18n";
import { completeActivity, upsertActivity } from "../activity";
import type { DatabaseClient } from "../db";
import { activeService } from "../lib/app-paths";
import { historyAccount } from "../track/history-account";
import { countQueued } from "../track/queue";
import { type ActivityPage, importAniListActivity, readImportCursor, requestFullHistory } from "./activity-import";
import { AnilistApiError, anilistGraphql } from "./client";
import { importNewTitles } from "./new-titles";
import { readAnilistAuth } from "./store";

export type HistoryImportStatus = {
	phase: "idle" | "running" | "waiting" | "error";
	imported: number;
	/** unix ms; set while paused for AniList's rate limit */
	waitUntil: number | null;
	/** AniList is set to not record some watch activity, so those episodes cannot be imported */
	activityDisabled: boolean;
	/** the user chose the whole history, not only from last week on */
	fullHistory: boolean;
	/** oldest activity the full walk reached (unix s); null outside a full walk */
	reachedAt: number | null;
	/** when the AniList account was made (unix s): the full walk ends there, so it is 100% */
	accountSince: number | null;
	/** why the last run stopped */
	error: string | null;
};

const SOURCE = "anilist-history";
// leave a few requests for list updates made while importing
const RESERVE = 5;
const QUEUE_POLL_MS = 5_000;
const QUEUE_WAIT_MAX_MS = 60_000;
const RATE_LIMIT_WAIT_MS = 60_000;

let status: HistoryImportStatus = { phase: "idle", imported: 0, waitUntil: null, activityDisabled: false, fullHistory: false, reachedAt: null, accountSince: null, error: null };
let controller: AbortController | null = null;
let remaining = Number.POSITIVE_INFINITY;
let resetAt: number | null = null;

export function getHistoryImportStatus(db: DatabaseClient): HistoryImportStatus {
	const account = historyAccount();
	return { ...status, fullHistory: account ? readImportCursor(db, account)?.scope === "full" : false };
}

/** Opt-in from the service settings offer or Settings: restart the import as a full walk back in time. */
export function importFullHistory(db: DatabaseClient): void {
	const account = historyAccount();
	if (activeService() !== "anilist" || !account) {
		return;
	}
	// a running import would write its own cursor over this one
	abortHistoryImport();
	requestFullHistory(db, account);
	startHistoryImport(db);
}

function setStatus(next: Partial<HistoryImportStatus>): void {
	status = { ...status, ...next };
	if (status.phase === "running" || status.phase === "waiting") {
		upsertActivity({
			source: SOURCE,
			title: t("main.historyImport.title"),
			body: status.phase === "waiting" ? t("main.historyImport.waiting") : t("main.historyImport.running", { count: status.imported }),
		});
	}
}

const VIEWER_QUERY = `query { Viewer { createdAt options { activityMergeTime disabledListActivity { type disabled } } } }`;
const PAGE_QUERY = `query ($userId: Int, $page: Int, $greater: Int, $lesser: Int) {
	Page(page: $page, perPage: 50) {
		pageInfo { hasNextPage }
		activities(userId: $userId, type: ANIME_LIST, sort: ID_DESC, createdAt_greater: $greater, createdAt_lesser: $lesser) {
			... on ListActivity { id status progress createdAt media { id episodes title { romaji english native } } }
		}
	}
}`;

type PageResponse = {
	Page: {
		pageInfo: { hasNextPage: boolean };
		activities: Array<{
			id?: number;
			status?: string | null;
			progress?: string | null;
			createdAt?: number;
			media?: { id: number; episodes?: number | null; title: { romaji: string | null; english: string | null; native: string | null } } | null;
		} | null>;
	};
};

export function abortHistoryImport(): void {
	controller?.abort();
	controller = null;
}

/** Copies AniList watch activity into History once in full, then only what is new. One run at a time. */
export function startHistoryImport(db: DatabaseClient): void {
	const auth = readAnilistAuth();
	const account = historyAccount();
	if (controller || activeService() !== "anilist" || !auth || !account) {
		return;
	}
	const run = new AbortController();
	controller = run;
	const { signal } = run;
	const onRateLimit = (left: number, reset: number | null) => {
		remaining = left;
		resetAt = reset;
	};
	const request = async <T>(query: string, variables: Record<string, unknown> = {}): Promise<T> => {
		for (;;) {
			try {
				return await anilistGraphql<T>({ query, variables, token: auth.accessToken, signal, onRateLimit });
			} catch (error) {
				// the client retries a 429 once; this keeps waiting, the import has no deadline
				if (!(error instanceof AnilistApiError) || error.status !== 429 || signal.aborted) {
					throw error;
				}
				setStatus({ phase: "waiting", waitUntil: Date.now() + RATE_LIMIT_WAIT_MS });
				await sleep(RATE_LIMIT_WAIT_MS, undefined, { signal });
				setStatus({ phase: "running", waitUntil: null });
			}
		}
	};
	const waitTurn = async () => {
		// list updates go first, but a stuck one (offline, refused) must not stall the import; RESERVE keeps room for it
		for (let waited = 0; waited < QUEUE_WAIT_MAX_MS && (await countQueued(db)) > 0; waited += QUEUE_POLL_MS) {
			await sleep(QUEUE_POLL_MS, undefined, { signal });
		}
		if (remaining <= RESERVE && resetAt) {
			const until = resetAt * 1000 + 500;
			if (until > Date.now()) {
				setStatus({ phase: "waiting", waitUntil: until });
				await sleep(until - Date.now(), undefined, { signal });
				setStatus({ phase: "running", waitUntil: null });
			}
			remaining = Number.POSITIVE_INFINITY;
		}
	};
	const fetchPage = async (args: { page: number; createdAtGreater?: number; createdAtLesser?: number }): Promise<ActivityPage> => {
		const data = await request<PageResponse>(PAGE_QUERY, { userId: auth.userId, page: args.page, greater: args.createdAtGreater, lesser: args.createdAtLesser });
		return {
			hasNextPage: data.Page.pageInfo.hasNextPage,
			rawCount: data.Page.activities.length,
			items: data.Page.activities.flatMap((row) =>
				row?.id && row.createdAt
					? [
							{
								id: row.id,
								status: row.status ?? "",
								progress: row.progress ?? null,
								createdAt: row.createdAt,
								media: row.media
									? { id: row.media.id, episodes: row.media.episodes ?? null, title: row.media.title.romaji ?? row.media.title.english ?? row.media.title.native ?? "" }
									: null,
							},
						]
					: [],
			),
		};
	};

	void (async () => {
		setStatus({ phase: "running", imported: 0, waitUntil: null, reachedAt: null, error: null });
		try {
			await waitTurn();
			const viewer = await request<{
				Viewer: { createdAt: number | null; options: { activityMergeTime: number | null; disabledListActivity: Array<{ type: string; disabled: boolean } | null> | null } };
			}>(VIEWER_QUERY);
			const options = viewer.Viewer.options;
			const activityDisabled = (options.disabledListActivity ?? []).some((row) => row?.disabled && (row.type === "CURRENT" || row.type === "REPEATING"));
			setStatus({ activityDisabled, accountSince: viewer.Viewer.createdAt ?? null });
			await waitTurn();
			try {
				await importNewTitles(db, account, request);
			} catch (error) {
				if (signal.aborted) {
					throw error;
				}
				// the history import goes on without them; the next sync asks again
				logger.warn("anilist new titles failed", error);
			}
			const result = await importAniListActivity({
				db,
				account,
				mergeMinutes: options.activityMergeTime ?? 0,
				fetchPage,
				waitTurn,
				signal,
				onProgress: (imported) => setStatus({ imported }),
				onReached: (at) => setStatus({ reachedAt: at }),
			});
			setStatus({ phase: "idle", waitUntil: null, reachedAt: null });
			completeActivity({ source: SOURCE, title: t("main.historyImport.title"), body: t("main.historyImport.done", { count: result.imported }), status: "ok" });
		} catch (error) {
			if (signal.aborted) {
				// a newer run may already own the status and the activity row
				if (controller === null) {
					setStatus({ phase: "idle", waitUntil: null });
					completeActivity({ source: SOURCE, title: t("main.historyImport.title"), status: "ok" });
				}
				return;
			}
			const message = error instanceof Error ? error.message : String(error);
			logger.warn("anilist history import failed", message);
			setStatus({ phase: "error", waitUntil: null, error: message });
			completeActivity({ source: SOURCE, title: t("main.historyImport.title"), body: t("main.historyImport.failed", { message }), status: "error" });
		} finally {
			if (controller === run) {
				controller = null;
			}
		}
	})();
}

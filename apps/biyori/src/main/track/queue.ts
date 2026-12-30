import { randomUUID } from "node:crypto";
import { logger } from "@biyori/logger";
import { t } from "@biyori/translations/i18n";
import { and, asc, count, eq } from "drizzle-orm";
import { z } from "zod";
import { formatHistoryStamp } from "../../lib/history-stamp";
import { parseHistoryChanges } from "../../lib/schemas/history-changes";
import { type ListStatus, listStatusSchema } from "../../shared/list";
import { clearActivity, completeActivity, upsertActivity } from "../activity";
import type { DatabaseClient } from "../db";
import { anime, history, listEntry, syncQueue } from "../db/schema";
import { activeService } from "../lib/app-paths";
import { setAppNotice } from "../notice";
import { activeProvider } from "../providers";
import type { EntryChanges, EntryPatch } from "../providers/types";
import { sendWebhookUpdate } from "../share/webhook";
import { accountKey, credentialsStore } from "../stores";
import { historyAccount, ownHistory } from "./history-account";
import { dropForeignQueue, markQueueOwner } from "./queue-owner";
import { historyChanges, localIsoDate, marksEpisodeAdvanced } from "./tracker-progress";

export const queuePayloadSchema = z.object({
	status: listStatusSchema.optional(),
	progress: z.number().int().optional(),
	score: z.number().int().nullable().optional(),
	notes: z.string().optional(),
	rewatching: z.boolean().optional(),
	timesRewatched: z.number().int().optional(),
	dateStarted: z.string().nullable().optional(),
	dateCompleted: z.string().nullable().optional(),
});

export type QueuePayload = z.infer<typeof queuePayloadSchema>;

const QUEUE_RETRY_MS = 5 * 60 * 1000;
const historyFlushListeners = new Set<() => void>();

export function subscribeHistoryFlush(listener: () => void): () => void {
	historyFlushListeners.add(listener);
	return () => {
		historyFlushListeners.delete(listener);
	};
}

function notifyHistoryFlush(): void {
	for (const listener of historyFlushListeners) {
		listener();
	}
}

function nowStamp(): string {
	return formatHistoryStamp(Date.now());
}

function parsePayload(raw: string): QueuePayload {
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return {};
	}
	const parsed = queuePayloadSchema.safeParse(json);
	return parsed.success ? parsed.data : {};
}

function yieldToEventLoop(): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, 0);
	});
}

let flushing = false;
let flushAgain = false;
/** Rejections per anime this session; a change the service keeps refusing is dropped after REJECT_LIMIT. */
const rejections = new Map<number, number>();
/** Items that failed in the current flush, so the loop moves on to the others without retrying them. */
let failedThisFlush = new Set<number>();
const REJECT_LIMIT = 5;

/** A 4xx other than auth (handled by re-login) and rate limits: sending it again will not help. */
export function rejectedByService(error: unknown): boolean {
	const status = (error as { status?: unknown } | null)?.status;
	return typeof status === "number" && status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 429;
}
let retryTimer: ReturnType<typeof setInterval> | null = null;
let queueDb: DatabaseClient | null = null;

/** The edit without its undefined fields, plus the dates it sets itself: a first episode starts the title, "Completed" finishes it. */
function completeEdit(
	current: { episodesWatched: number; status: string; dateStarted: string | null; dateCompleted: string | null } | undefined,
	payload: QueuePayload,
): QueuePayload {
	// undefined would drop the same field of an earlier unsent edit when both are merged
	const edit: QueuePayload = Object.fromEntries(Object.entries(payload).filter(([, value]) => value !== undefined));
	if (!current || (edit.progress === undefined && edit.status === undefined)) {
		return edit;
	}
	if (edit.dateStarted === undefined && !current.dateStarted && (edit.progress ?? current.episodesWatched) >= 1) {
		edit.dateStarted = localIsoDate();
	}
	if (edit.dateCompleted === undefined && !current.dateCompleted && (edit.status ?? current.status) === "Completed") {
		edit.dateCompleted = localIsoDate();
	}
	return edit;
}

async function applyLocalUpdate(db: DatabaseClient, animeId: number, payload: QueuePayload): Promise<void> {
	const rows = await db.select().from(listEntry).where(eq(listEntry.animeId, animeId)).limit(1);
	const current = rows[0];
	if (!current) {
		return;
	}
	const dateStarted = payload.dateStarted !== undefined ? payload.dateStarted : current.dateStarted;
	const dateCompleted = payload.dateCompleted !== undefined ? payload.dateCompleted : current.dateCompleted;
	await db
		.update(listEntry)
		.set({
			status: payload.status ?? current.status,
			episodesWatched: payload.progress ?? current.episodesWatched,
			score: payload.score !== undefined ? payload.score : current.score,
			notes: payload.notes ?? current.notes,
			rewatching: payload.rewatching !== undefined ? (payload.rewatching ? 1 : 0) : current.rewatching,
			timesRewatched: payload.timesRewatched ?? current.timesRewatched,
			dateStarted,
			dateCompleted,
			started: dateStarted,
			completed: dateCompleted,
			lastUpdated: new Date().toISOString(),
		})
		.where(eq(listEntry.animeId, animeId));
}

export async function countQueued(db: DatabaseClient): Promise<number> {
	const rows = await db.select({ value: count() }).from(syncQueue);
	return rows[0]?.value ?? 0;
}

export async function enqueueUpdate(
	db: DatabaseClient,
	options: {
		animeId: number;
		title: string;
		episode: number;
		payload: QueuePayload;
	},
): Promise<void> {
	const currentRows = await db
		.select({
			status: listEntry.status,
			episodesWatched: listEntry.episodesWatched,
			score: listEntry.score,
			notes: listEntry.notes,
			rewatching: listEntry.rewatching,
			timesRewatched: listEntry.timesRewatched,
			dateStarted: listEntry.dateStarted,
			dateCompleted: listEntry.dateCompleted,
		})
		.from(listEntry)
		.where(eq(listEntry.animeId, options.animeId))
		.limit(1);
	const current = currentRows[0];
	const advancedNow = marksEpisodeAdvanced(current ? { episodesWatched: current.episodesWatched, rewatching: current.rewatching === 1 } : undefined, options.payload);
	const replay = current?.rewatching === 1 || options.payload.rewatching === true;
	const changes = historyChanges(current ? { ...current, notes: current.notes ?? "", rewatching: current.rewatching === 1 } : undefined, options.payload);
	const edit = completeEdit(current, options.payload);
	await applyLocalUpdate(db, options.animeId, edit);
	const owner = credentialsStore.get("activeAccount");
	if (owner) {
		// a later login as another account of this service drops these instead of sending them there
		markQueueOwner(db, accountKey(owner));
	}
	const existing = await db.select().from(syncQueue).where(eq(syncQueue.animeId, options.animeId)).limit(1);
	const merged: QueuePayload = {
		...(existing[0] ? parsePayload(existing[0].payload) : {}),
		...edit,
	};
	await db
		.insert(syncQueue)
		.values({
			animeId: options.animeId,
			mode: "update",
			payload: JSON.stringify(merged),
			createdAt: new Date().toISOString(),
		})
		.onConflictDoUpdate({
			target: syncQueue.animeId,
			set: {
				mode: "update",
				payload: JSON.stringify(merged),
			},
		});
	const queued = await db
		.select()
		.from(history)
		.where(and(eq(history.kind, "queued"), eq(history.animeId, options.animeId), ownHistory()))
		.limit(1);
	if (queued[0]) {
		await db
			.update(history)
			.set({
				title: options.title,
				episode: options.episode,
				lastModified: nowStamp(),
				advanced: replay ? 0 : advancedNow || queued[0].advanced === 1 ? 1 : 0,
				changes: JSON.stringify({ ...parseHistoryChanges(queued[0].changes), ...changes }),
			})
			.where(eq(history.id, queued[0].id));
	} else {
		await db.insert(history).values({
			id: randomUUID(),
			animeId: options.animeId,
			title: options.title,
			episode: options.episode,
			lastModified: nowStamp(),
			kind: "queued",
			advanced: replay || !advancedNow ? 0 : 1,
			changes: JSON.stringify(changes),
			account: historyAccount(),
		});
	}
	scheduleFlush(db);
}

/** Start periodic retry (Taiga-style history timer). Safe to call once. */
export function initQueueFlush(db: DatabaseClient): void {
	queueDb = db;
	if (retryTimer) {
		return;
	}
	retryTimer = setInterval(() => {
		if (queueDb) {
			scheduleFlush(queueDb);
		}
	}, QUEUE_RETRY_MS);
	scheduleFlush(db);
}

function scheduleFlush(db: DatabaseClient): void {
	setTimeout(() => {
		void flushQueue(db);
	}, 0);
}

export async function flushQueue(db: DatabaseClient): Promise<void> {
	if (flushing) {
		flushAgain = true;
		return;
	}
	flushing = true;
	failedThisFlush = new Set();
	let saved = false;
	try {
		do {
			flushAgain = false;
			saved = (await flushNext(db)) || saved;
		} while (flushAgain);
	} finally {
		flushing = false;
	}
	if (saved) {
		notifyHistoryFlush();
	}
}

async function flushNext(db: DatabaseClient): Promise<boolean> {
	const provider = activeProvider();
	if (!provider.isConnected()) {
		return false;
	}
	dropForeignQueue(db);

	const items = await db.select().from(syncQueue).orderBy(asc(syncQueue.createdAt)).limit(1);
	const item = items[0];
	if (!item || failedThisFlush.has(item.animeId)) {
		return false;
	}

	const rows = await db
		.select({
			id: anime.id,
			title: anime.title,
			episodes: anime.episodes,
			coverUrl: anime.coverUrl,
			private: listEntry.private,
			status: listEntry.status,
			rewatching: listEntry.rewatching,
			episodesWatched: listEntry.episodesWatched,
			score: listEntry.score,
			notes: listEntry.notes,
			timesRewatched: listEntry.timesRewatched,
			dateStarted: listEntry.dateStarted,
			dateCompleted: listEntry.dateCompleted,
			remoteEntryId: listEntry.remoteEntryId,
		})
		.from(anime)
		.innerJoin(listEntry, eq(listEntry.animeId, anime.id))
		.where(eq(anime.id, item.animeId))
		.limit(1);
	const row = rows[0];
	if (!row) {
		await db.delete(syncQueue).where(eq(syncQueue.animeId, item.animeId));
		flushAgain = true;
		return false;
	}

	const payload = parsePayload(item.payload);
	const remaining = await countQueued(db);
	const progress = payload.progress ?? row.episodesWatched;
	const title = remaining > 1 ? t("main.list.updatingQueued", { queued: remaining }) : t("main.list.updating");
	setAppNotice(title);
	upsertActivity({
		source: "list-update",
		title: t("main.list.updateTitle", { title: row.title }),
		body: remaining > 1 ? t("main.list.updateToEpisodeQueued", { episode: progress, queued: remaining }) : t("main.list.updateToEpisode", { episode: progress }),
	});

	try {
		const entry: EntryPatch = {
			status: (payload.status ?? row.status) as ListStatus,
			rewatching: payload.rewatching ?? row.rewatching === 1,
			progress,
			score: payload.score === undefined ? row.score : payload.score,
			timesRewatched: payload.timesRewatched ?? row.timesRewatched,
			notes: payload.notes ?? row.notes,
			dateStarted: payload.dateStarted ?? row.dateStarted,
			dateCompleted: payload.dateCompleted ?? row.dateCompleted,
			remoteEntryId: row.remoteEntryId,
		};
		const statusEdited = payload.status !== undefined || payload.rewatching !== undefined;
		const changes: EntryChanges = { ...payload, ...(statusEdited ? { status: entry.status, rewatching: entry.rewatching } : {}) };
		// an unreadable payload does not say what was edited: send the whole entry
		const listRow = await provider.saveEntry(item.animeId, Object.keys(changes).length > 0 ? changes : entry, entry);

		// only drop the row we sent: an update queued while the request was in flight merged into it and must still go out
		const sent = await db
			.delete(syncQueue)
			.where(and(eq(syncQueue.animeId, item.animeId), eq(syncQueue.payload, item.payload)))
			.returning({ animeId: syncQueue.animeId });
		if (sent.length === 0) {
			// local entry already holds the newer values; keep them, only record the remote id
			await db.update(listEntry).set({ remoteEntryId: listRow.remoteEntryId }).where(eq(listEntry.animeId, item.animeId));
			flushAgain = true;
			return true;
		}

		await db
			.update(listEntry)
			.set({
				status: listRow.status,
				episodesWatched: listRow.episodesWatched,
				score: listRow.score,
				notes: listRow.notes,
				rewatching: listRow.rewatching,
				timesRewatched: listRow.timesRewatched,
				dateStarted: listRow.dateStarted ?? row.dateStarted,
				dateCompleted: listRow.dateCompleted ?? row.dateCompleted,
				started: listRow.started ?? row.dateStarted,
				completed: listRow.completed ?? row.dateCompleted,
				lastUpdated: listRow.lastUpdated,
				remoteEntryId: listRow.remoteEntryId,
				private: listRow.private,
			})
			.where(eq(listEntry.animeId, item.animeId));

		await db
			.update(history)
			.set({ kind: "history", lastModified: nowStamp() })
			.where(and(eq(history.kind, "queued"), eq(history.animeId, item.animeId)));
		sendWebhookUpdate({
			service: activeService(),
			anime: row,
			entry: { status: listRow.status, progress: listRow.episodesWatched, rewatching: listRow.rewatching === 1, score: listRow.score ?? null },
			private: (listRow.private ?? row.private) === 1,
		});

		rejections.delete(item.animeId);
		const left = await countQueued(db);
		if (left === 0) {
			setAppNotice("");
			clearActivity("list-update");
		} else {
			flushAgain = true;
			await yieldToEventLoop();
		}
		return true;
	} catch (error) {
		logger.warn("list update failed", { animeId: item.animeId, error });
		failedThisFlush.add(item.animeId);
		const rejected = rejectedByService(error);
		// a refused entry must not hold up the others; a network or server error stops this flush
		flushAgain = rejected;
		const count = rejected ? (rejections.get(item.animeId) ?? 0) + 1 : 0;
		if (rejected && count >= REJECT_LIMIT) {
			rejections.delete(item.animeId);
			await db.delete(syncQueue).where(eq(syncQueue.animeId, item.animeId));
			await db.delete(history).where(and(eq(history.kind, "queued"), eq(history.animeId, item.animeId)));
			completeActivity({
				source: "list-update",
				title: t("main.list.updateTitle", { title: row.title }),
				body: t("main.list.rejectedBody"),
				status: "error",
				target: { action: "openTitle", animeId: item.animeId },
			});
			return false;
		}
		if (rejected) {
			rejections.set(item.animeId, count);
		}
		// move it behind the others so one entry the remote keeps rejecting cannot block the whole queue
		await db.update(syncQueue).set({ createdAt: new Date().toISOString() }).where(eq(syncQueue.animeId, item.animeId));
		const title = t("main.list.failedWillRetry");
		setAppNotice(title);
		completeActivity({
			source: "list-update",
			title: t("main.list.updateTitle", { title: row.title }),
			body: t("main.list.failedBody"),
			status: "error",
			target: { action: "retrySync", animeId: item.animeId },
		});
		/* stay queued; retry timer will try again */
		return false;
	}
}

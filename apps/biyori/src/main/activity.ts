import { randomUUID } from "node:crypto";
import { logger } from "@biyori/logger";
import { and, desc, eq, lt, or } from "drizzle-orm";
import type { DatabaseClient } from "./db";
import { activity } from "./db/schema";

export const ACTIVITY_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type ActivityKind = "notice" | "activity";
export type ActivityStatus = "ok" | "error";

export type LiveActivity = {
	source: string;
	title: string;
	body: string;
};

/** The row's main action in the activity feed; "pickTitle" and every error row count as waiting on the user. */
export type ActivityAction = "play" | "openTitle" | "pickTitle" | "retrySync" | "signIn" | "openTorrents" | "librarySettings";

/** What a row points at, so the feed can show its poster and run its action. */
export type ActivityTarget = {
	action: ActivityAction;
	animeId?: number;
	episode?: number;
	/** when the row reached Biyori, for rows dated by the service: unread compares against this */
	arrivedAt?: string;
};

export type PersistedActivity = {
	id: string;
	kind: ActivityKind;
	source: string;
	title: string;
	body: string;
	status: ActivityStatus;
	createdAt: string;
	target: ActivityTarget | null;
};

function parseTarget(value: string | null): ActivityTarget | null {
	if (!value) {
		return null;
	}
	try {
		const parsed = JSON.parse(value) as ActivityTarget;
		return typeof parsed?.action === "string" ? parsed : null;
	} catch {
		return null;
	}
}

export type ActivitySnapshot = {
	live: LiveActivity[];
	items: PersistedActivity[];
};

type Listener = (snapshot: ActivitySnapshot) => void;

const live = new Map<string, LiveActivity>();
let items: PersistedActivity[] = [];
let db: DatabaseClient | null = null;
const listeners = new Set<Listener>();

export function activityCutoffIso(now = Date.now()): string {
	return new Date(now - ACTIVITY_MAX_AGE_MS).toISOString();
}

export function filterFreshActivities(rows: PersistedActivity[], now = Date.now()): PersistedActivity[] {
	const cutoff = activityCutoffIso(now);
	return rows.filter((row) => row.createdAt >= cutoff);
}

function snapshot(): ActivitySnapshot {
	return {
		live: [...live.values()],
		items,
	};
}

function emit(): void {
	const next = snapshot();
	for (const listener of listeners) {
		listener(next);
	}
}

function persistRow(row: PersistedActivity): void {
	// newest first also for rows dated in the past by the service
	items = filterFreshActivities([row, ...items.filter((item) => item.id !== row.id)]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	emit();
	const database = db;
	if (!database) {
		return;
	}
	// drizzle builders are lazy: without .run() nothing is written
	try {
		database
			.insert(activity)
			.values({ ...row, target: row.target ? JSON.stringify(row.target) : null })
			.onConflictDoUpdate({ target: activity.id, set: { createdAt: row.createdAt } })
			.run();
	} catch (error) {
		logger.warn("activity persist failed", error);
	}
}

async function loadPersisted(): Promise<PersistedActivity[]> {
	if (!db) {
		return filterFreshActivities(items);
	}
	const loaded = await db.select().from(activity).orderBy(desc(activity.createdAt));
	return filterFreshActivities(
		loaded.map((row) => ({
			id: row.id,
			kind: row.kind as ActivityKind,
			source: row.source,
			title: row.title,
			body: row.body,
			status: row.status as ActivityStatus,
			createdAt: row.createdAt,
			target: parseTarget(row.target),
		})),
	);
}

async function purgeExpired(): Promise<void> {
	if (!db) {
		items = filterFreshActivities(items);
		return;
	}
	// also drops routine ok runs persisted before they stopped being recorded
	await db.delete(activity).where(or(lt(activity.createdAt, activityCutoffIso()), and(eq(activity.kind, "activity"), eq(activity.status, "ok"))));
}

export async function initActivityCenter(database: DatabaseClient): Promise<void> {
	db = database;
	await purgeExpired();
	items = await loadPersisted();
	emit();
}

export function getActivitySnapshot(): ActivitySnapshot {
	return snapshot();
}

export function subscribeActivity(listener: Listener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function upsertActivity(input: { source: string; title: string; body?: string }): void {
	live.set(input.source, {
		source: input.source,
		title: input.title,
		body: input.body ?? "",
	});
	emit();
}

export function clearActivity(source: string): void {
	if (!live.delete(source)) {
		return;
	}
	emit();
}

// routine successes only clear the live row; history keeps errors and notices
export function completeActivity(input: { source: string; title: string; body?: string; status: ActivityStatus; target?: ActivityTarget }): void {
	live.delete(input.source);
	if (input.status === "ok") {
		emit();
		return;
	}
	// the same failure again (e.g. a retry while offline) moves the existing row up instead of adding one
	const same = items.find(
		(item) => item.kind === "activity" && item.source === input.source && item.title === input.title && item.body === (input.body ?? "") && item.status === input.status,
	);
	persistRow({
		id: same?.id ?? randomUUID(),
		kind: "activity",
		source: input.source,
		title: input.title,
		body: input.body ?? "",
		status: input.status,
		createdAt: new Date().toISOString(),
		target: input.target ?? null,
	});
}

export function pushNotice(input: { id?: string; source: string; title: string; body?: string; createdAt?: string; target?: ActivityTarget }): void {
	persistRow({
		id: input.id ?? randomUUID(),
		kind: "notice",
		source: input.source,
		title: input.title,
		body: input.body ?? "",
		status: "ok",
		createdAt: input.createdAt ?? new Date().toISOString(),
		target: input.target ?? null,
	});
}

export function dismissActivity(id?: string): void {
	items = id ? items.filter((item) => item.id !== id) : [];
	emit();
	if (!db) {
		return;
	}
	try {
		(id ? db.delete(activity).where(eq(activity.id, id)) : db.delete(activity)).run();
	} catch (error) {
		logger.warn("activity dismiss failed", error);
	}
}

export function resetActivityCenterForTests(): void {
	db = null;
	live.clear();
	items = [];
	listeners.clear();
}

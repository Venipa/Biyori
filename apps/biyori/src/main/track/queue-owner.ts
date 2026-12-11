import { log } from "@biyori/logger";
import { eq } from "drizzle-orm";
import type { DatabaseClient } from "../db";
import { appSetting, history, syncQueue } from "../db/schema";
import { accountKey, credentialsStore } from "../stores";

const QUEUE_OWNER_KEY = "sync.queueOwner";

type Db = Pick<DatabaseClient, "select" | "insert" | "delete">;

/** On disconnect: the unsent edits belong to this account (one DB per service, not per account). */
export function markQueueOwner(db: Db, owner: string): void {
	db.insert(appSetting)
		.values({ key: QUEUE_OWNER_KEY, value: owner })
		.onConflictDoUpdate({ target: appSetting.key, set: { value: owner } })
		.run();
}

/** Before a flush or import: drops edits a different account of this service left unsent, so they never reach this account's list. */
export function dropForeignQueue(db: Db): void {
	const owner = db.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, QUEUE_OWNER_KEY)).get()?.value;
	const active = credentialsStore.get("activeAccount");
	if (!owner || !active) {
		return;
	}
	if (owner !== accountKey(active)) {
		log.info("dropping unsent list edits of another account", { owner, active: accountKey(active) });
		db.delete(syncQueue).run();
		db.delete(history).where(eq(history.kind, "queued")).run();
	}
	db.delete(appSetting).where(eq(appSetting.key, QUEUE_OWNER_KEY)).run();
}

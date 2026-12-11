import { applyPendingAccountSwitch } from "../accounts/switch";
import { initActivityCenter } from "../activity";
import type { DatabaseClient } from "../db";
import { initDatabase } from "../db";
import { claimLegacyHistory } from "../track/history-account";
import { Service } from "./service";

let db: DatabaseClient | undefined;

export function getDb(): DatabaseClient {
	if (!db) {
		throw new Error("Database not initialized. Call boot() first.");
	}
	return db;
}

export default class DatabaseService extends Service {
	readonly name = "database";
	readonly order = 0;

	async beforeLoad(): Promise<void> {
		applyPendingAccountSwitch();
		db = await initDatabase();
		claimLegacyHistory(db);
		await initActivityCenter(db);
	}
}

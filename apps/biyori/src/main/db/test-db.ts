import { Database } from "bun:sqlite";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { DatabaseClient } from ".";
import * as schema from "./schema";

/** Tests only: an in-memory DB with the app's real migrations. */
export function migratedTestDb(): { sqlite: Database; db: DatabaseClient } {
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: join(import.meta.dir, "../../../drizzle") });
	// biome-ignore lint/suspicious/noExplicitAny: bun-sqlite drizzle stands in for the app's better-sqlite3 client
	return { sqlite, db: db as any };
}

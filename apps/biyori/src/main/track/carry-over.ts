import { randomUUID } from "node:crypto";
import { logger as log } from "@biyori/logger";
import { desc, eq, inArray, ne } from "drizzle-orm";
import { parseStoredTitles, titleStrings } from "../../lib/anime-titles";
import { inFileMatches } from "../../lib/file-matches";
import { foldPath } from "../../lib/folder-path";
import type { AppSettings } from "../../lib/schemas/app-settings";
import type { FolderRule } from "../../lib/schemas/folder-rule";
import { displayTitleFromRow } from "../anilist/map";
import type { DatabaseClient } from "../db";
import { anime, appSetting, listEntry } from "../db/schema";
import type { AccountService } from "../stores";
import { readFileMatches, saveFileMatches } from "./file-matches";

/** The database of a list service; the other services' ones are only read. */
export type ServiceDb = { service: AccountService; db: DatabaseClient };

type SourceRow = typeof anime.$inferSelect;
/** `folders` are the source's anime numbers, as `<service>:<id>`; `copies` has the id of each rule's copy, to keep them in order */
type Carried = { files: string[]; rules: string[]; folders: string[]; copies: Record<string, string> };
/** AniList and MyAnimeList numbers of the same title, for rows stored without the other one. */
export type IdPair = { anilistId: number; malId: number };
export type Unresolved = { service: AccountService; id: number };

// what was taken over before, so a match or rule removed here does not come back from the other service
const KEY = "library_carried_over";

function readCarried(db: DatabaseClient): Carried {
	const row = db.select({ value: appSetting.value }).from(appSetting).where(eq(appSetting.key, KEY)).get();
	try {
		const stored = JSON.parse(row?.value ?? "{}") as Partial<Carried>;
		return { files: stored.files ?? [], rules: stored.rules ?? [], folders: stored.folders ?? [], copies: stored.copies ?? {} };
	} catch {
		return { files: [], rules: [], folders: [], copies: {} };
	}
}

function writeCarried(db: DatabaseClient, carried: Carried): void {
	const value = JSON.stringify(carried);
	db.insert(appSetting).values({ key: KEY, value }).onConflictDoUpdate({ target: appSetting.key, set: { value } }).run();
}

function rowsById(db: DatabaseClient, ids: readonly number[]): Map<number, SourceRow> {
	const rows =
		ids.length === 0
			? []
			: db
					.select()
					.from(anime)
					.where(inArray(anime.id, [...new Set(ids)]))
					.all();
	return new Map(rows.map((row) => [row.id, row]));
}

/** Rules from before they stored their service: the service whose anime has the rule's number and title. */
export function withRuleService(rules: readonly FolderRule[], databases: readonly ServiceDb[], active: AccountService): FolderRule[] {
	const untagged = rules.filter((rule) => !rule.service).map((rule) => rule.animeId);
	const known = databases.map(({ service, db }) => ({ service, rows: rowsById(db, untagged) }));
	return rules.map((rule) => {
		if (rule.service) {
			return rule;
		}
		const named = known.find(({ rows }) => {
			const row = rows.get(rule.animeId);
			return row && [row.title, ...titleStrings(parseStoredTitles(row.titles))].includes(rule.title);
		});
		return { ...rule, service: named?.service ?? known.find(({ rows }) => rows.has(rule.animeId))?.service ?? active };
	});
}

/** A title on the other service; `shift` is added to the episode number when it is a later part of that title. */
type Counterpart = { id: number; shift: number };

/**
 * Finds the anime of another service in `target`, and adds it there when only its number is known. Null when the number is not known.
 * AniList can split a show that MyAnimeList lists as one title: the parts share its number, and the episodes of a later part go on
 * from the earlier ones. Undefined when the length of an earlier part is not known.
 */
function counterpartIn(target: ServiceDb, { service: source, db }: ServiceDb, pairs: readonly IdPair[]): (row: SourceRow) => Counterpart | null | undefined {
	// highest number first, so the maps end up with the first part
	const own = target.db.select({ id: anime.id, malId: anime.malId, anilistId: anime.anilistId }).from(anime).orderBy(desc(anime.id)).all();
	const ids = new Set(own.map((row) => row.id));
	const byMal = new Map(own.filter((row) => row.malId != null).map((row) => [row.malId, row.id]));
	const byAnilist = new Map(own.filter((row) => row.anilistId != null).map((row) => [row.anilistId, row.id]));
	const malOf = new Map(pairs.map((pair) => [pair.anilistId, pair.malId]));
	const anilistOf = new Map(pairs.map((pair) => [pair.malId, pair.anilistId]));
	const malIdOf = (row: { id: number; malId: number | null }) => (source === "myanimelist" ? row.id : (row.malId ?? (source === "anilist" ? malOf.get(row.id) : null) ?? null));
	const sourceRows = db.select({ id: anime.id, malId: anime.malId, episodes: anime.episodes }).from(anime).orderBy(anime.id).all();
	const parts = Map.groupBy(sourceRows, malIdOf);
	return (row) => {
		const malId = malIdOf(row);
		const earlier = malId == null ? [] : (parts.get(malId) ?? []).filter((part) => part.id < row.id);
		if (earlier.some((part) => part.episodes === 0)) {
			return undefined;
		}
		const shift = earlier.reduce((sum, part) => sum + part.episodes, 0);
		const anilistId = source === "anilist" ? row.id : (row.anilistId ?? (malId == null ? null : anilistOf.get(malId)) ?? null);
		const known = (malId != null && byMal.get(malId)) || (anilistId != null && byAnilist.get(anilistId)) || null;
		const id = target.service === "myanimelist" ? malId : target.service === "anilist" ? (anilistId ?? known) : known;
		if (id == null) {
			return null;
		}
		if (!ids.has(id)) {
			// a stub like the ones for related titles: the page loads the rest when it is opened
			target.db
				.insert(anime)
				.values({
					id,
					title: row.title,
					titles: row.titles,
					type: row.type,
					episodes: row.episodes,
					durationMinutes: row.durationMinutes,
					averageScore: 0,
					isAdult: row.isAdult,
					season: row.season,
					airingStatus: row.airingStatus,
					coverUrl: row.coverUrl,
					malId: target.service === "myanimelist" ? null : malId,
				})
				.run();
			ids.add(id);
		}
		return { id, shift };
	};
}

/** One service's folders, rules and hand matches, copied into `target`'s database in one go. */
function carryFrom(target: ServiceDb, source: ServiceDb, rules: readonly FolderRule[], pairs: readonly IdPair[]) {
	const carried = readCarried(target.db);
	// copies do not go back: one removed on its first service would return from here
	const copies = readCarried(source.db);
	const copiedFolders = new Set(copies.folders);
	const doneFiles = new Set([...carried.files, ...copies.files]);
	const doneRules = new Set(carried.rules);
	const doneFolders = new Set(carried.folders);
	const byHand = inFileMatches(readFileMatches(target.db));
	const files = readFileMatches(source.db).filter((match) => !doneFiles.has(match.path) && !byHand(match.path));
	const sourceRules = rules.filter((rule) => rule.service === source.service && !rule.carried && !doneRules.has(rule.id));
	const folderKey = (row: SourceRow) => `${source.service}:${row.id}`;
	const owners = source.db
		.select()
		.from(anime)
		.where(ne(anime.folder, ""))
		.all()
		.filter((row) => !doneFolders.has(folderKey(row)));
	const rows = rowsById(
		source.db,
		[...files, ...sourceRules].map((entry) => entry.animeId),
	);
	const counterpart = counterpartIn(target, source, pairs);
	const unresolved = new Set<number>();
	const unchecked = new Set<number>();
	const find = (row: SourceRow | undefined) => {
		const found = row ? counterpart(row) : null;
		if (row && found === null) {
			unresolved.add(row.id);
		}
		return found ?? null;
	};
	const lengthHere = (id: number) =>
		target.db
			.select({ episodes: anime.episodes, loadedAt: anime.staleAt, listed: listEntry.animeId })
			.from(anime)
			.leftJoin(listEntry, eq(listEntry.animeId, anime.id))
			.where(eq(anime.id, id))
			.get();
	// with fewer episodes there the title is split or counted differently, e.g. without a prologue, and every number could be wrong
	const fits = (row: SourceRow | undefined, { id, shift }: Counterpart) => {
		const episodes = lengthHere(id)?.episodes ?? 0;
		return episodes === 0 || episodes >= shift + (row?.episodes ?? 0);
	};

	const newFiles = files.flatMap((match) => {
		const row = rows.get(match.animeId);
		const found = find(row);
		return found && fits(row, found) ? [{ ...match, animeId: found.id, episode: match.episode + found.shift }] : [];
	});
	const newRules = sourceRules.flatMap((rule) => {
		const row = rows.get(rule.animeId);
		const found = find(row);
		if (!found || !fits(row, found)) {
			return [];
		}
		const here = lengthHere(found.id);
		if (here?.listed == null && here?.loadedAt == null) {
			// a stub's length is not the service's own
			unchecked.add(found.id);
			return [];
		}
		return [{ from: rule.id, rule: { ...rule, animeId: found.id, offset: rule.offset + found.shift, service: target.service, carried: true, id: randomUUID() } }];
	});
	const newOwners = owners.flatMap((row) => {
		const found = find(row);
		// a folder belongs to one title, which the first part stands for
		return !found || found.shift > 0 || copiedFolders.has(`${target.service}:${found.id}`) ? [] : [{ row, animeId: found.id }];
	});
	// a folder set or found here stays as it is
	const own = target.db.select({ id: anime.id, folder: anime.folder }).from(anime).where(ne(anime.folder, "")).all();
	const owning = new Set(own.map((row) => row.id));
	const owned = new Set(own.map((row) => foldPath(row.folder)));
	const folders: string[] = [];
	for (const { row, animeId } of newOwners) {
		if (!owning.has(animeId) && !owned.has(foldPath(row.folder))) {
			target.db.update(anime).set({ folder: row.folder }).where(eq(anime.id, animeId)).run();
			owning.add(animeId);
			folders.push(row.folder);
		}
	}
	if (newFiles.length > 0) {
		saveFileMatches(target.db, newFiles);
	}
	if (newFiles.length > 0 || newRules.length > 0 || newOwners.length > 0) {
		writeCarried(target.db, {
			files: [...carried.files, ...newFiles.map((match) => match.path)],
			rules: [...carried.rules, ...newRules.map((entry) => entry.from)],
			folders: [...carried.folders, ...newOwners.map(({ row }) => folderKey(row))],
			copies: { ...carried.copies, ...Object.fromEntries(newRules.map((entry) => [entry.from, entry.rule.id])) },
		});
	}
	return {
		rules: newRules,
		paths: [...newFiles.map((match) => match.path), ...newRules.map((entry) => entry.rule.path), ...folders],
		unresolved: [...unresolved].map((id) => ({ service: source.service, id })),
		unchecked: [...unchecked],
	};
}

/**
 * Each service numbers its anime differently, so it has its own folders, hand matches and folder rules. This copies the ones of the
 * other services, once each; afterwards the copies are changed and removed on their own. What has no counterpart yet is tried again next time.
 * Returns all rules with the new copies among them, every path whose files have to be matched again, the titles whose number on `target` is not known,
 * and the titles of `target` to load before their rules can be copied.
 */
export function carryOver(
	target: ServiceDb,
	others: readonly ServiceDb[],
	rules: readonly FolderRule[],
	language: AppSettings["titleLanguage"],
	pairs: readonly IdPair[] = [],
): { rules: FolderRule[]; paths: string[]; unresolved: Unresolved[]; unchecked: number[] } {
	const results = others.flatMap((source) => {
		try {
			return [target.db.transaction(() => carryFrom(target, source, rules, pairs))];
		} catch (error) {
			// a database last opened by an older version can lack a column; it is read again once that service was used
			log.warn("library matches of another service could not be read", { service: source.service, error });
			return [];
		}
	});
	const added = results.flatMap((result) => result.rules);
	const titles = rowsById(
		target.db,
		added.map(({ rule }) => rule.animeId),
	);
	const { copies } = readCarried(target.db);
	const all = [...rules];
	for (const { from, rule } of added) {
		const row = titles.get(rule.animeId);
		// the first rule that covers a file wins, so a copy goes before the copies of the rules its original comes before
		const later = new Set(rules.slice(rules.findIndex((entry) => entry.id === from) + 1).map((entry) => copies[entry.id]));
		const next = all.findIndex((entry) => later.has(entry.id));
		all.splice(next < 0 ? all.length : next, 0, row ? { ...rule, title: displayTitleFromRow(row.title, row.titles, language) } : rule);
	}
	return {
		rules: all,
		paths: results.flatMap((result) => result.paths),
		unresolved: results.flatMap((result) => result.unresolved),
		unchecked: [...new Set(results.flatMap((result) => result.unchecked))],
	};
}

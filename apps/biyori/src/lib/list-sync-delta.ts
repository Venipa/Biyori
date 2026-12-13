const FULL_IMPORT_MS = 24 * 60 * 60 * 1000;
// stamps are written when a sync ends; the margin covers edits made while it ran and clock skew
const DELTA_MARGIN_MS = 15 * 60 * 1000;

/** When to fetch list changes from, or null when a full import is due: a new account, an old stamp, or the last full import over a day ago (deletions only show up in a full one). */
export function listDeltaSince(stamp: { at: string; fullAt?: string } | null, now = Date.now()): string | null {
	const at = stamp ? Date.parse(stamp.at) : Number.NaN;
	const fullAt = stamp?.fullAt ? Date.parse(stamp.fullAt) : Number.NaN;
	if (!Number.isFinite(at) || !Number.isFinite(fullAt) || now - fullAt >= FULL_IMPORT_MS) {
		return null;
	}
	return new Date(at - DELTA_MARGIN_MS).toISOString();
}

/** Entries at or after the cut-off (unix seconds), for a list sorted newest change first; a missing time counts as old. */
export function changedSince<T extends { updatedAt?: number | null }>(entries: T[], cutoff: number): T[] {
	const end = entries.findIndex((entry) => (entry.updatedAt ?? 0) < cutoff);
	return end < 0 ? entries : entries.slice(0, end);
}

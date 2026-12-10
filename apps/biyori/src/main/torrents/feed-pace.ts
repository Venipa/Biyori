/** Waits so RSS hosts (nyaa etc.) never see more than one scheduled fetch per interval, and back off after 429/503. */

const DEFAULT_BACKOFF_MS = 60 * 60 * 1000;
const MIN_BACKOFF_MS = 5 * 60 * 1000;
const MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;

/** Delay before the first scheduled fetch after a restart: never earlier than one interval after the last fetch or the end of a backoff. */
export function firstFetchDelay(now: number, lastFetchedAt: number, blockedUntil: number, intervalMs: number, minDelayMs: number): number {
	return Math.max(minDelayMs, lastFetchedAt + intervalMs - now, blockedUntil - now);
}

/** Retry-After (seconds or HTTP date) in ms, clamped to 5 min .. 24 h; 1 h when missing or unreadable. */
export function backoffMs(retryAfter: string | null, now: number): number {
	const value = retryAfter?.trim() ?? "";
	let ms = DEFAULT_BACKOFF_MS;
	if (/^\d+$/.test(value)) {
		ms = Number(value) * 1000;
	} else if (value) {
		const at = Date.parse(value);
		if (!Number.isNaN(at)) {
			ms = at - now;
		}
	}
	return Math.min(MAX_BACKOFF_MS, Math.max(MIN_BACKOFF_MS, ms));
}

export function isRateLimited(status: number): boolean {
	return status === 429 || status === 503;
}

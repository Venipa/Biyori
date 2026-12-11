/** Waits out a 429's Retry-After (seconds, capped at 60 s; 5 s when missing or a date); rejects when `signal` aborts. */
export function waitRetryAfter(response: Response, signal?: AbortSignal): Promise<void> {
	void response.body?.cancel().catch(() => undefined);
	const raw = response.headers.get("Retry-After");
	const seconds = raw == null || raw.trim() === "" ? Number.NaN : Number(raw);
	const ms = (Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), 60) : 5) * 1000;
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(signal.reason);
			return;
		}
		const onAbort = () => {
			clearTimeout(timer);
			reject(signal?.reason);
		};
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}

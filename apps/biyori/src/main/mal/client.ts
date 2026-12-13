import { addTransferBytes, trackedFetch } from "../http-stats";
import { waitRetryAfter } from "../lib/retry-after";

const MAL_API_URL = "https://api.myanimelist.net/v2";

export class MalApiError extends Error {
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.name = "MalApiError";
		this.status = status;
	}
}

/** Paging links come from the response: never send the token to another host. */
export function malUrl(path: string): string {
	if (!/^https?:/.test(path)) {
		return `${MAL_API_URL}${path}`;
	}
	if (!path.startsWith(`${MAL_API_URL}/`)) {
		throw new Error("MyAnimeList returned a link to another host");
	}
	return path;
}

export async function malRequest(options: {
	path: string;
	token: string;
	method?: "GET" | "PATCH" | "DELETE";
	form?: Record<string, string>;
	signal?: AbortSignal;
}): Promise<unknown> {
	let retriedRateLimit = false;
	for (;;) {
		const timeout = AbortSignal.timeout(20_000);
		const response = await trackedFetch(malUrl(options.path), {
			method: options.method ?? "GET",
			headers: {
				Accept: "application/json",
				Authorization: `Bearer ${options.token}`,
				...(options.form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
			},
			body: options.form ? new URLSearchParams(options.form).toString() : undefined,
			signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
		});
		if (response.status === 429 && !retriedRateLimit) {
			retriedRateLimit = true;
			await waitRetryAfter(response, options.signal);
			continue;
		}
		const text = await response.text();
		addTransferBytes(Buffer.byteLength(text));
		if (!response.ok) {
			throw new MalApiError(`MyAnimeList ${response.status}: ${text.slice(0, 200)}`, response.status);
		}
		return text ? JSON.parse(text) : null;
	}
}

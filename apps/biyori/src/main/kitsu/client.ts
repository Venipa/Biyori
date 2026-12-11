import { addTransferBytes, trackedFetch } from "../http-stats";
import { waitRetryAfter } from "../lib/retry-after";

export const KITSU_USER_AGENT = "Biyori/1.0";

export const KITSU_API_URL = "https://kitsu.app/api/edge";

export class KitsuApiError extends Error {
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.name = "KitsuApiError";
		this.status = status;
	}
}

/** JSON:API errors are `{ errors: [{ title, detail }] }`; fall back to the raw text. */
export function kitsuErrorMessage(status: number, text: string): string {
	try {
		const first = (JSON.parse(text) as { errors?: { title?: unknown; detail?: unknown }[] }).errors?.[0];
		const message = first?.detail ?? first?.title;
		if (typeof message === "string" && message) {
			return `Kitsu ${status}: ${message}`;
		}
	} catch {
		// not JSON
	}
	return `Kitsu ${status}: ${text.slice(0, 200)}`;
}

/** Relative paths go to the API; absolute ones (links.next) only when they stay on it, so the token never leaves Kitsu. */
function kitsuUrl(path: string): string {
	if (!/^https?:/.test(path)) {
		return `${KITSU_API_URL}${path}`;
	}
	if (!path.startsWith(`${KITSU_API_URL}/`)) {
		throw new KitsuApiError("Kitsu returned a link to another host", 0);
	}
	return path;
}

type KitsuRequest = {
	path: string;
	token?: string;
	method?: "GET" | "POST" | "PATCH" | "DELETE";
	body?: unknown;
	signal?: AbortSignal;
};

async function send(options: KitsuRequest): Promise<unknown> {
	const url = kitsuUrl(options.path);
	let retriedRateLimit = false;
	for (;;) {
		const timeout = AbortSignal.timeout(20_000);
		const response = await trackedFetch(url, {
			method: options.method ?? "GET",
			headers: {
				// Cloudflare challenges generic agents (node, curl) on kitsu.app
				"User-Agent": KITSU_USER_AGENT,
				Accept: "application/vnd.api+json",
				...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
				...(options.body ? { "Content-Type": "application/vnd.api+json" } : {}),
			},
			body: options.body ? JSON.stringify(options.body) : undefined,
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
			throw new KitsuApiError(kitsuErrorMessage(response.status, text), response.status);
		}
		return text ? JSON.parse(text) : null;
	}
}

// Kitsu documents no rate limit: send one request at a time
let tail: Promise<unknown> = Promise.resolve();

export function kitsuRequest(options: KitsuRequest): Promise<unknown> {
	const run = tail.then(
		() => send(options),
		() => send(options),
	);
	tail = run.catch(() => undefined);
	return run;
}

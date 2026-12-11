import { z } from "zod";
import { trackedFetch } from "../http-stats";
import { waitRetryAfter } from "../lib/retry-after";

const ANILIST_GRAPHQL_URL = "https://graphql.anilist.co";
const USER_AGENT = "Biyori/1.0";

const graphqlErrorSchema = z.object({
	message: z.string(),
	status: z.number().optional(),
});

const graphqlResponseSchema = z.object({
	data: z.unknown().optional(),
	errors: z.array(graphqlErrorSchema).optional(),
});

export class AnilistApiError extends Error {
	readonly status: number;

	constructor(message: string, status: number) {
		super(message);
		this.name = "AnilistApiError";
		this.status = status;
	}
}

let transferBytes = 0;

export function resetAnilistTransferBytes(): void {
	transferBytes = 0;
}

export function getAnilistTransferBytes(): number {
	return transferBytes;
}

export async function anilistGraphql<T>(options: { query: string; variables?: Record<string, unknown>; token?: string; signal?: AbortSignal }): Promise<T> {
	const headers: Record<string, string> = {
		Accept: "application/json",
		"Content-Type": "application/json",
		"User-Agent": USER_AGENT,
	};
	if (options.token) {
		headers.Authorization = `Bearer ${options.token}`;
	}

	let retriedRateLimit = false;

	for (;;) {
		// per attempt, so a long Retry-After wait does not use up the retry's time
		const timeout = AbortSignal.timeout(20_000);
		const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
		const requestBody = JSON.stringify({
			query: options.query,
			variables: options.variables ?? {},
		});
		transferBytes += Buffer.byteLength(requestBody);
		const response = await trackedFetch(ANILIST_GRAPHQL_URL, {
			method: "POST",
			headers,
			body: requestBody,
			signal,
		});

		if (response.status === 429 && !retriedRateLimit) {
			retriedRateLimit = true;
			// AniList sends Retry-After: 60; retrying sooner lands in the same window
			await waitRetryAfter(response, options.signal);
			continue;
		}

		const text = await response.text();
		transferBytes += Buffer.byteLength(text);
		let json: unknown;
		try {
			json = JSON.parse(text) as unknown;
		} catch {
			throw new AnilistApiError("Invalid AniList response", response.status);
		}
		const parsed = graphqlResponseSchema.safeParse(json);
		if (!parsed.success) {
			throw new AnilistApiError("Invalid AniList response", response.status);
		}

		const firstError = parsed.data.errors?.[0];
		if (firstError) {
			throw new AnilistApiError(firstError.message, firstError.status ?? response.status);
		}

		if (!response.ok) {
			throw new AnilistApiError(`AniList request failed (${response.status})`, response.status);
		}

		return parsed.data.data as T;
	}
}

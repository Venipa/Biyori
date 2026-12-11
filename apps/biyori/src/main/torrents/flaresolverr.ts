import * as electron from "electron";
import { trackedFetch } from "../http-stats";

type SolverCookie = { name: string; value: string; domain?: string; path?: string; expires?: number; secure?: boolean; httpOnly?: boolean };
type Clearance = { cookies: SolverCookie[]; userAgent: string };
type CookieDetails = { url: string; name: string; value: string; domain?: string; path?: string; secure?: boolean; httpOnly?: boolean; expirationDate?: number };
type Io = {
	fetch: (url: string, init?: RequestInit) => Promise<Response>;
	solverFetch: (url: string, init?: RequestInit) => Promise<Response>;
	setCookie: (details: CookieDetails) => Promise<void>;
};

const SOLVE_TIMEOUT_MS = 70_000;
const clearances = new Map<string, Clearance>();
// host -> time until which solving is skipped: a clearance that did not work (e.g. solver on another IP) must not be re-solved per request
const failedUntil = new Map<string, number>();
const FAILED_SOLVE_PAUSE_MS = 30 * 60 * 1000;

const defaultIo: Io = {
	fetch: trackedFetch,
	solverFetch: (url, init) => fetch(url, init),
	// net.fetch sends the default session's cookie jar (see fetchPastCloudflare); absent outside Electron (bun tests)
	setCookie: async (details) => {
		await electron.session?.defaultSession.cookies.set(details);
	},
};

export function clearClearanceCache(): void {
	clearances.clear();
	failedUntil.clear();
}

/** A bot-check interstitial: 403/503 from DDoS-Guard (nyaa), flagged by cf-mitigated, or served by cloudflare with a challenge page. */
export async function isBotChallenge(response: Response): Promise<boolean> {
	if (response.status !== 403 && response.status !== 503) {
		return false;
	}
	const server = response.headers.get("server")?.toLowerCase();
	if (server === "ddos-guard" || response.headers.get("cf-mitigated")?.toLowerCase() === "challenge") {
		return true;
	}
	if (server !== "cloudflare") {
		return false;
	}
	const body = await response.clone().text();
	return /just a moment|cf-challenge|challenge-platform|cf_chl_/i.test(body);
}

async function solveClearance(solverUrl: string, url: string, io: Io): Promise<Clearance> {
	const response = await io.solverFetch(`${solverUrl.replace(/\/+$/, "")}/v1`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ cmd: "request.get", url, maxTimeout: 60_000 }),
		signal: AbortSignal.timeout(SOLVE_TIMEOUT_MS),
	});
	const data = (await response.json()) as { status?: string; message?: string; solution?: { cookies?: SolverCookie[]; userAgent?: string } };
	if (!response.ok || data.status !== "ok" || !data.solution?.userAgent) {
		throw new Error(`FlareSolverr could not solve the challenge: ${data.message ?? response.status}`);
	}
	return { cookies: data.solution.cookies ?? [], userAgent: data.solution.userAgent };
}

/**
 * Fetch that solves a bot-check challenge (DDoS-Guard, Cloudflare) through FlareSolverr (once per host, then reuses the clearance).
 * Without a solver URL it is a plain tracked fetch.
 * Cookies go into the default session's cookie store and the request asks for credentials "include":
 * Electron's net.fetch is Chromium fetch, where a hand-written Cookie header is a forbidden header, but the session jar is documented
 * for net.fetch ("issue requests from the default session"; ClientRequest credentials/useSessionCookies).
 */
export async function fetchPastCloudflare(url: string, init: RequestInit | undefined, solverUrl: string, io: Io = defaultIo): Promise<Response> {
	const host = new URL(url).host;
	const send = () => {
		const headers = new Headers(init?.headers);
		const cached = clearances.get(host);
		if (cached) {
			headers.set("User-Agent", cached.userAgent);
		}
		return io.fetch(url, { ...init, headers, credentials: "include" });
	};
	const first = await send();
	if (!solverUrl || !(await isBotChallenge(first))) {
		return first;
	}
	if (Date.now() < (failedUntil.get(host) ?? 0)) {
		throw new Error(`The bot check still blocks ${host}; FlareSolverr is paused for this host after a failed solve`);
	}
	const clearance = await solveClearance(solverUrl, url, io);
	for (const cookie of clearance.cookies) {
		await io.setCookie({
			url: new URL(url).origin,
			name: cookie.name,
			value: cookie.value,
			domain: cookie.domain,
			path: cookie.path,
			secure: cookie.secure,
			httpOnly: cookie.httpOnly,
			expirationDate: cookie.expires && cookie.expires > 0 ? cookie.expires : undefined,
		});
	}
	clearances.set(host, clearance);
	const retry = await send();
	if (await isBotChallenge(retry)) {
		clearances.delete(host);
		failedUntil.set(host, Date.now() + FAILED_SOLVE_PAUSE_MS);
		throw new Error(`The bot check still blocks ${host} after FlareSolverr`);
	}
	return retry;
}

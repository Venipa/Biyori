// namespace import: outside Electron (bun tests) the module has no `net` export
import * as electron from "electron";

const startedAt = Date.now();

let connectionsSucceeded = 0;
let connectionsFailed = 0;

export function appUptimeSeconds(): number {
	return Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
}

export function connectionCounts(): {
	succeeded: number;
	failed: number;
} {
	return {
		succeeded: connectionsSucceeded,
		failed: connectionsFailed,
	};
}

let transferBytes = 0;

/** Bytes sent and received by list-service API calls since the last reset (sync status size). */
export function addTransferBytes(bytes: number): void {
	transferBytes += bytes;
}

export function getTransferBytes(): number {
	return transferBytes;
}

export function resetTransferBytes(): void {
	transferBytes = 0;
}

export async function trackedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
	try {
		// net.fetch uses Chromium's stack (system proxy/PAC); bun tests run outside Electron, where net is missing
		const net = electron.net as typeof electron.net | undefined;
		const response = net ? await net.fetch(input instanceof URL ? input.href : input, init) : await fetch(input, init);
		if (response.ok) {
			connectionsSucceeded += 1;
		} else {
			connectionsFailed += 1;
		}
		return response;
	} catch (error) {
		connectionsFailed += 1;
		throw error;
	}
}

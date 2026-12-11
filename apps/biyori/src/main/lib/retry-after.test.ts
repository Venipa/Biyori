import { describe, expect, test } from "bun:test";
import { waitRetryAfter } from "./retry-after";

const limited = (retryAfter: string) => new Response(null, { status: 429, headers: { "Retry-After": retryAfter } });

describe("waitRetryAfter", () => {
	test("honors a zero wait", async () => {
		const started = Date.now();
		await waitRetryAfter(limited("0"));
		expect(Date.now() - started).toBeLessThan(500);
	});

	test("abort ends a long wait", async () => {
		const controller = new AbortController();
		const wait = waitRetryAfter(limited("60"), controller.signal);
		controller.abort(new Error("stop"));
		await expect(wait).rejects.toThrow("stop");
	});
});

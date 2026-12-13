import { expect, mock, test } from "bun:test";

const store: Record<string, unknown> = {};
mock.module("../stores", () => ({
	accountKey: (ref: { service: string; id: number }) => `${ref.service}:${ref.id}`,
	credentialsStore: { get: (key: string) => store[key], set: (key: string, value: unknown) => (store[key] = value) },
}));
mock.module("./reauth", () => ({ markReauthRequired: () => undefined }));
const { createTokenStore } = await import("./token-store");

class ApiError extends Error {
	constructor(
		message: string,
		readonly status: number,
	) {
		super(message);
	}
}

test("a disconnect during a token refresh is not undone when the refresh finishes", async () => {
	store.activeAccount = { service: "myanimelist", id: 3 };
	store.tokens = { "myanimelist:3": { accessToken: "old", refreshToken: "r", expiresAt: 0 } };
	let finish: (tokens: { accessToken: string; refreshToken: string; expiresAt: number }) => void = () => undefined;
	const tokens = createTokenStore({
		service: "myanimelist",
		label: "MAL",
		scoreFormat: "POINT_10",
		refresh: () => new Promise((resolve) => (finish = resolve)),
		ApiError,
	});
	const call = tokens.withToken(async (token) => token);
	await Promise.resolve();
	// the user presses Disconnect while the refresh is in flight
	store.activeAccount = null;
	store.tokens = {};
	finish({ accessToken: "new", refreshToken: "r2", expiresAt: Date.now() + 3_600_000 });
	await call;
	expect(store.tokens).toEqual({});
});

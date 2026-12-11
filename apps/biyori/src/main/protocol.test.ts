import { describe, expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {} }));
mock.module("./anilist/connect", () => ({ handleBiyoriDeepLink: () => false }));
mock.module("./handlers/tray-state", () => ({ setTrayState: () => {} }));
mock.module("./mal/connect", () => ({ handleMalDeepLink: () => false }));
const { redactDeepLink } = await import("./protocol");

describe("redactDeepLink", () => {
	test("hides tokens and codes, keeps the rest", () => {
		expect(redactDeepLink("biyori://anilist/callback#access_token=eyJ.abc&token_type=Bearer&expires_in=31536000")).toBe(
			"biyori://anilist/callback#access_token=<redacted>&token_type=Bearer&expires_in=31536000",
		);
		expect(redactDeepLink("biyori://mal/callback?code=xyz&state=s")).toBe("biyori://mal/callback?code=<redacted>&state=s");
	});
});

import { expect, test } from "bun:test";
import { rejectsToken } from "./rejects-token";

test("a refused community action keeps the login, a rejected token does not", () => {
	expect(rejectsToken("Forbidden", 403, true)).toBe(false);
	expect(rejectsToken("Forbidden", 403)).toBe(true);
	expect(rejectsToken("Unauthorized", 401, true)).toBe(true);
	expect(rejectsToken("Invalid token", 400, true)).toBe(true);
	expect(rejectsToken("Too Many Requests", 429)).toBe(false);
});

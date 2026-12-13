import { expect, test } from "bun:test";
import { isLocalHost } from "./http";

test("only local host names reach the now-playing server", () => {
	expect(isLocalHost("127.0.0.1:17464", 17464)).toBe(true);
	expect(isLocalHost("localhost:17464", 17464)).toBe(true);
	expect(isLocalHost("evil.example:17464", 17464)).toBe(false);
	expect(isLocalHost(undefined, 17464)).toBe(false);
});

import { expect, test } from "bun:test";
import { subscribeAuthEvents } from "./auth-events";
import { clearReauth, isReauthFlagged, markReauthRequired } from "./reauth";

test("marks once per outage, emits expired, and clears on login", () => {
	const events: unknown[] = [];
	const off = subscribeAuthEvents((event) => events.push(event));
	markReauthRequired("kitsu");
	markReauthRequired("kitsu");
	expect(events).toEqual([{ phase: "expired", service: "kitsu" }]);
	expect(isReauthFlagged("kitsu")).toBe(true);
	clearReauth("kitsu");
	expect(isReauthFlagged("kitsu")).toBe(false);
	markReauthRequired("kitsu");
	expect(events).toHaveLength(2);
	clearReauth("kitsu");
	off();
});

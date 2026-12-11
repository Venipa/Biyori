import { describe, expect, mock, test } from "bun:test";

const file: Record<string, unknown> = {};
let relaunches = 0;
mock.module("../stores", () => ({
	accountKey: (ref: { service: string; id: number }) => `${ref.service}:${ref.id}`,
	credentialsStore: { get: (key: string) => file[key], set: (key: string, value: unknown) => (file[key] = value) },
}));
mock.module("../handlers/quit-handler", () => ({ requestAppRelaunch: () => Promise.resolve(void relaunches++) }));
const { activateAccount } = await import("./switch");

describe("activateAccount", () => {
	test("signed out + anilist login activates in place", () => {
		file.activeAccount = null;
		expect(activateAccount({ service: "anilist", id: 1 }, null)).toBe("active");
		expect(file.activeAccount).toEqual({ service: "anilist", id: 1 });
	});

	test("signed out + another service relaunches, since the open DB is the AniList one", () => {
		file.activeAccount = null;
		const before = relaunches;
		expect(activateAccount({ service: "kitsu", id: 2 }, null)).toBe("relaunching");
		expect(file.activeAccount).toBeNull();
		expect(file.pendingAccount).toEqual({ service: "kitsu", id: 2 });
		expect(relaunches).toBe(before + 1);
	});
});

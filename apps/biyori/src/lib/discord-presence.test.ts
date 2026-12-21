import { expect, test } from "bun:test";
import { discordStatus, presenceParts } from "./discord-presence";

const labels = { episode: (episode: number) => `Episode ${episode}`, watching: "Watching" };
const source = { title: "Frieren", episode: 7, startedAt: 1000, userName: "me", isPrivate: false };

test("follows the presence options", () => {
	expect(presenceParts(source, { showElapsedTime: true, discordShowButton: true, discordShowAccount: true }, labels)).toEqual({
		details: "Frieren",
		state: "Episode 7",
		start: 1000,
		smallText: "me",
		button: true,
	});
	expect(presenceParts({ ...source, episode: null }, { showElapsedTime: false, discordShowButton: false, discordShowAccount: false }, labels)).toEqual({
		details: "Frieren",
		state: "Watching",
		start: undefined,
		smallText: undefined,
		button: false,
	});
});

test("private entries show nothing", () => {
	expect(presenceParts({ ...source, isPrivate: true }, { showElapsedTime: true, discordShowButton: true, discordShowAccount: true }, labels)).toBeNull();
});

test("status follows the saved setting, then the client", () => {
	expect(discordStatus(false, true)).toBe("off");
	expect(discordStatus(true, false)).toBe("waiting");
	expect(discordStatus(true, true)).toBe("connected");
});

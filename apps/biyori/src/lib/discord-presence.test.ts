import { expect, test } from "bun:test";
import { discordStatus, type PresenceOptions, presenceParts, steadyTimes } from "./discord-presence";

const NOW = 1_000_000;
const labels = { episode: (episode: number) => `Episode ${episode}`, watching: "Watching" };
const source = { title: "Frieren", episode: 7, startedAt: 1000, userName: "me", isPrivate: false, playback: null };
const all: PresenceOptions = { showElapsedTime: true, discordShowButton: true, discordShowAccount: true, discordStatusName: "app" };
const playback = { position: 100, duration: 1420.25, paused: false };

test("follows the presence options", () => {
	expect(presenceParts(source, all, labels, NOW)).toEqual({ details: "Frieren", state: "Episode 7", start: 1000, smallText: "me", button: true });
	expect(
		presenceParts({ ...source, episode: null }, { showElapsedTime: false, discordShowButton: false, discordShowAccount: false, discordStatusName: "app" }, labels, NOW),
	).toEqual({ details: "Frieren", state: "Watching", smallText: undefined, button: false });
});

test("the title replaces the app name and stays in the card", () => {
	const parts = presenceParts(source, { ...all, discordStatusName: "title" }, labels, NOW);
	expect(parts).toMatchObject({ name: "Frieren", details: "Frieren", state: "Episode 7" });
});

test("a connected player sends its position, none while paused or with the time off", () => {
	expect(presenceParts({ ...source, playback }, all, labels, NOW)).toMatchObject({ start: 900_000, end: 2_320_250 });
	expect(presenceParts({ ...source, playback: { ...playback, paused: true } }, all, labels, NOW)?.start).toBeUndefined();
	expect(presenceParts({ ...source, playback }, { ...all, showElapsedTime: false }, labels, NOW)?.end).toBeUndefined();
});

test("times stay put until a seek, a new file or a pause", () => {
	const last = { start: 900_000, end: 2_320_250 };
	expect(steadyTimes(last, { start: 901_000, end: 2_321_250 })).toBe(last);
	expect(steadyTimes(last, { start: 870_000, end: 2_290_250 }).start).toBe(870_000);
	expect(steadyTimes(last, { start: 901_000, end: 2_000_000 }).end).toBe(2_000_000);
	expect(steadyTimes(last, {})).toEqual({});
	expect(steadyTimes({}, last)).toBe(last);
});

test("private entries show nothing", () => {
	expect(presenceParts({ ...source, isPrivate: true }, all, labels, NOW)).toBeNull();
});

test("status follows the saved setting, then the client", () => {
	expect(discordStatus(false, true)).toBe("off");
	expect(discordStatus(true, false)).toBe("waiting");
	expect(discordStatus(true, true)).toBe("connected");
});

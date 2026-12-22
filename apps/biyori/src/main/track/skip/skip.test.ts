import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { activeSection, type PlaybackSection } from "../../../lib/playback-sections";
import type { PlayerLink } from "../connections";
import { findSkipSections, sectionsFromChapters } from "./find";
import { SkipPrompt } from "./prompt";
import { fileKey, SkipStore } from "./store";

describe("sections from chapters", () => {
	const chapters = (...list: Array<[string, number]>) => list.map(([title, time]) => ({ title, time }));

	test("takes the names releases use", () => {
		expect(sectionsFromChapters(chapters(["Episode", 0], ["Intro", 68], ["Episode", 157], ["Credits", 1343], ["Episode", 1425]), 1474)).toEqual({
			opening: { start: 68, end: 157 },
			ending: { start: 1343, end: 1425 },
		});
		expect(sectionsFromChapters(chapters(["OP1", 0], ["Part A", 90], ["ED", 1380]), 1470)).toEqual({ opening: { start: 0, end: 90 }, ending: { start: 1380, end: 1470 } });
	});

	test("a cold open called Intro loses to a real opening, and odd lengths don't count", () => {
		expect(sectionsFromChapters(chapters(["Intro", 0], ["Opening", 80], ["Part A", 170]), 1470)?.opening).toEqual({ start: 80, end: 170 });
		expect(sectionsFromChapters(chapters(["Intro", 0], ["Main", 20]), 1470)).toBeNull();
		expect(sectionsFromChapters(chapters(["Chapter 1", 0], ["Chapter 2", 90], ["Operation", 700], ["Edge", 790]), 880)).toBeNull();
	});
});

describe("finding sections", () => {
	const OPENING = { start: 60, end: 150 };
	const ENDING = { start: 1300, end: 1390 };

	/** Files named by episode; the fake detector needs `needs` other episodes. */
	async function setup(count: number, needs: number, unreadable: string[] = []) {
		const folder = await mkdtemp(join(tmpdir(), "biyori-skip-"));
		const files = Array.from({ length: count }, (_, index) => join(folder, `${index + 1}.mkv`));
		await Promise.all(files.map((path) => writeFile(path, path)));
		const reads: string[] = [];
		const options = {
			store: new SkipStore(new Database(":memory:")),
			stopped: () => false,
			hana: {
				episodeSound: async (path: string) => {
					reads.push(path);
					return unreadable.includes(path.slice(folder.length + 1)) ? null : Buffer.from(path);
				},
				findSections: async (_own: Buffer, others: Buffer[]) => (others.length >= needs ? { opening: OPENING, ending: ENDING } : {}),
			},
		};
		return { folder, files, reads, options, clean: () => rm(folder, { recursive: true }) };
	}

	test("reads only as many episodes as it needs, and a known file never again, also after a rename", async () => {
		const { folder, files, reads, options, clean } = await setup(6, 1);
		const [path, ...others] = files;
		expect(await findSkipSections({ path, others, ...options })).toEqual({ opening: OPENING, ending: ENDING });
		expect(reads).toEqual([files[0], files[1]]);
		const renamed = join(folder, "renamed.mkv");
		await rename(path, renamed);
		expect(await findSkipSections({ path: renamed, others, ...options })).toEqual({ opening: OPENING, ending: ENDING });
		// the next episode compares with the stored ones
		await findSkipSections({ path: files[1], others: [renamed, files[2]], ...options });
		expect(reads).toHaveLength(2);
		await clean();
	});

	test("stops after four comparisons, remembers that nothing was found, and skips unreadable files", async () => {
		const { files, reads, options, clean } = await setup(9, 99, ["2.mkv"]);
		const [path, ...others] = files;
		expect(await findSkipSections({ path, others, ...options })).toEqual({ opening: null, ending: null });
		expect(reads).toHaveLength(6);
		await findSkipSections({ path, others, ...options });
		expect(reads).toHaveLength(6);
		expect(await findSkipSections({ path: files[1], others: [path], ...options })).toBeNull();
		await clean();
	});

	test("an episode that was alone is compared once a second one is there", async () => {
		const { files, options, clean } = await setup(2, 1);
		expect(await findSkipSections({ path: files[0], others: [], ...options })).toEqual({ opening: null, ending: null });
		expect(await findSkipSections({ path: files[0], others: [files[1]], ...options })).toEqual({ opening: OPENING, ending: ENDING });
		expect(options.store.countRead(files)).toBe(2);
		await clean();
	});

	test("files that start the same but differ in size have different keys", async () => {
		const { folder, clean } = await setup(0, 1);
		const [a, b] = [join(folder, "a"), join(folder, "b")];
		await Promise.all([writeFile(a, Buffer.alloc(70_000)), writeFile(b, Buffer.alloc(70_001))]);
		expect(await fileKey(a)).not.toBe(await fileKey(b));
		await clean();
	});
});

describe("skip prompt", () => {
	const section: PlaybackSection = { kind: "opening", start: 68, end: 158 };
	function player() {
		const calls: Array<number | "shown" | "hidden"> = [];
		const link = { seek: (seconds: number) => calls.push(seconds), prompt: (prompt: unknown) => calls.push(prompt ? "shown" : "hidden") } as unknown as PlayerLink;
		return { calls, prompt: new SkipPrompt(link) };
	}

	test("button: shown once inside the section, removed after it, never seeks by itself", () => {
		const { calls, prompt } = player();
		for (const at of [67, 68, 100, 158]) {
			prompt.step(activeSection([section], at), "button");
		}
		expect(calls).toEqual(["shown", "hidden"]);
	});

	test("automatic: skips once; going back plays the opening", () => {
		const { calls, prompt } = player();
		prompt.step(activeSection([section], 69), "auto");
		prompt.step(activeSection([section], 158), "auto");
		prompt.step(activeSection([section], 68), "auto");
		expect(calls).toEqual([158, "shown"]);
		prompt.hide();
		expect(calls).toEqual([158, "shown", "hidden"]);
	});
});

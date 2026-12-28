import { describe, expect, test } from "bun:test";
import { withLiveProgress } from "./scan-progress";

describe("withLiveProgress", () => {
	test("progress that arrives after the scan ended is dropped", async () => {
		const seen: string[] = [];
		let late = () => {};
		const result = await withLiveProgress<string, number>(
			async (report) => {
				report("1/2");
				late = () => report("2/2");
				return 2;
			},
			(progress) => seen.push(progress),
		);
		late();
		expect(result).toBe(2);
		expect(seen).toEqual(["1/2"]);
	});

	test("progress after a failed scan is dropped too", async () => {
		const seen: string[] = [];
		let late = () => {};
		const run = withLiveProgress<string, number>(
			async (report) => {
				late = () => report("late");
				throw new Error("scan failed");
			},
			(progress) => seen.push(progress),
		);
		await expect(run).rejects.toThrow("scan failed");
		late();
		expect(seen).toEqual([]);
	});
});

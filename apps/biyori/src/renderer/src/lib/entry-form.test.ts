import { describe, expect, test } from "bun:test";
import type { AnimeInfoFormInput } from "@/lib/schemas/anime-list-entry";
import { adoptSaved } from "./entry-form";

const opened: AnimeInfoFormInput = {
	status: "Currently watching",
	progress: 11,
	notes: "",
	rewatching: false,
	score: null,
	timesRewatched: 0,
	dateStarted: "2026-12-01",
	dateCompleted: "",
	folder: "",
	fansub: "",
	userSynonyms: "",
};
const finished: AnimeInfoFormInput = { ...opened, status: "Completed", progress: 12, dateCompleted: "2026-12-29" };

describe("adoptSaved", () => {
	test("an untouched form follows the saved entry", () => {
		expect(adoptSaved({ values: opened, defaults: opened, editing: null, editBefore: undefined }, finished).values).toEqual(finished);
	});

	test("keeps unsaved edits and takes over the other fields", () => {
		const values: AnimeInfoFormInput = { ...opened, score: 80, progress: 5 };
		expect(adoptSaved({ values, defaults: opened, editing: null, editBefore: undefined }, finished).values).toEqual({ ...finished, score: 80, progress: 5 });
	});

	test("an open editor keeps its draft, and cancelling it gives the new saved value", () => {
		const values: AnimeInfoFormInput = { ...opened, dateCompleted: "2026-12-20" };
		const next = adoptSaved({ values, defaults: opened, editing: "dateCompleted", editBefore: "" }, finished);
		expect(next.values).toEqual({ ...finished, dateCompleted: "2026-12-20" });
		expect(next.editBefore).toBe("2026-12-29");
	});

	test("an open editor without a change shows the new saved value", () => {
		expect(adoptSaved({ values: opened, defaults: opened, editing: "dateCompleted", editBefore: "" }, finished).values.dateCompleted).toBe("2026-12-29");
	});
});

import { expect, test } from "bun:test";
import { FormApi } from "@tanstack/react-form";
import type { AnimeInfoFormInput } from "../../../../../lib/schemas/anime-list-entry";
import { dirtyFields, followSaved } from "./info-form";

const opened: AnimeInfoFormInput = {
	status: "Currently watching",
	progress: 2,
	notes: "",
	rewatching: false,
	score: null,
	timesRewatched: 0,
	dateStarted: "",
	dateCompleted: "",
	folder: "",
	fansub: "",
	userSynonyms: "",
};
const synced: AnimeInfoFormInput = { ...opened, progress: 4, score: 80 };
const openForm = () => new FormApi({ defaultValues: opened }) as unknown as Parameters<typeof followSaved>[0];

test("a sync moves the fields nobody edited, so + counts from the synced episode", () => {
	const form = openForm();
	followSaved(form, opened, synced);
	expect(form.state.values).toEqual(synced);
	expect(dirtyFields(form.state.values, synced)).toEqual([]);
});

test("an edit made before the sync stays and still counts as unsaved", () => {
	const form = openForm();
	form.setFieldValue("progress", 3);
	followSaved(form, opened, synced);
	expect(form.state.values).toEqual({ ...synced, progress: 3 });
	expect(dirtyFields(form.state.values, synced)).toEqual(["progress"]);
	// Discard goes to the synced values, not to the ones the page opened with
	form.reset();
	expect(form.state.values).toEqual(synced);
});

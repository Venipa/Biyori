import type { AnimeInfoFormInput } from "@/lib/schemas/anime-list-entry";

export type EditField = "rewatching" | "timesRewatched" | "dateStarted" | "dateCompleted" | "notes" | "userSynonyms" | "folder" | "fansub";

/** Form values with the open editor's draft left out (the value it had before editing). */
export function committedValues(values: AnimeInfoFormInput, editing: EditField | null, editBefore: unknown): AnimeInfoFormInput {
	return editing ? { ...values, [editing]: editBefore } : values;
}

/** Fields that differ from the saved baseline. */
export function dirtyFields(values: AnimeInfoFormInput, defaults: AnimeInfoFormInput): Array<keyof AnimeInfoFormInput> {
	return (Object.keys(defaults) as Array<keyof AnimeInfoFormInput>).filter((key) => !Object.is(values[key], defaults[key]));
}

/** Takes over a newer saved entry (the tracker or a sync changed it) and keeps the user's own unsaved edits, an open editor's draft included. */
export function adoptSaved(
	form: { values: AnimeInfoFormInput; defaults: AnimeInfoFormInput; editing: EditField | null; editBefore: unknown },
	saved: AnimeInfoFormInput,
): { values: AnimeInfoFormInput; editBefore: unknown } {
	const { values, defaults, editing, editBefore } = form;
	const committed = committedValues(values, editing, editBefore);
	const pick = (source: AnimeInfoFormInput, fields: Array<keyof AnimeInfoFormInput>) => Object.fromEntries(fields.map((field) => [field, source[field]]));
	const next: AnimeInfoFormInput = { ...saved, ...pick(committed, dirtyFields(committed, defaults)) };
	const drafted = editing && !Object.is(values[editing], editBefore) ? { ...next, ...pick(values, [editing]) } : next;
	return { values: drafted, editBefore: editing ? next[editing] : editBefore };
}

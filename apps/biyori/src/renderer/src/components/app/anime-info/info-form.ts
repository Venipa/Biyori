import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createContext, useContext } from "react";
import { type AnimeInfoFormInput, type AnimeInfoFormValues, animeInfoFormSchema } from "../../../../../lib/schemas/anime-list-entry";

type AnimeInfoSubmitMeta = { onValid?: (values: AnimeInfoFormValues) => Promise<void> };

export function useAnimeInfoFormApi(defaultValues: AnimeInfoFormInput) {
	return useForm({
		defaultValues,
		// RHF-like: validate on save, then re-validate on every change
		validationLogic: revalidateLogic(),
		validators: { onDynamic: animeInfoFormSchema },
		onSubmitMeta: {} as AnimeInfoSubmitMeta,
		onSubmit: ({ value, meta }) => meta.onValid?.(animeInfoFormSchema.parse(value)),
	});
}

type AnimeInfoFormContextValue = {
	form: ReturnType<typeof useAnimeInfoFormApi>;
	/** baseline for dirty checks; TanStack's options.defaultValues is not reactive */
	defaultValues: AnimeInfoFormInput;
	/** makes `values` the new saved baseline */
	resetTo: (values: AnimeInfoFormInput) => void;
	serverError: string | null;
	setServerError: (message: string | null) => void;
	/** the row whose inline editor is open; save and discard close it */
	editing: EditField | null;
	/** opens a row's editor (or with null commits and closes the open one) */
	setEditing: (field: EditField | null) => void;
	/** the open row's value from before its editor opened: the draft counts only after Enter or ✓ */
	editBefore: unknown;
	/** closes the open editor and puts its value back */
	cancelEditing: () => void;
};

export type EditField = "rewatching" | "timesRewatched" | "dateStarted" | "dateCompleted" | "notes" | "userSynonyms" | "folder" | "fansub";

export const AnimeInfoFormContext = createContext<AnimeInfoFormContextValue | null>(null);

export function useAnimeInfoForm(): AnimeInfoFormContextValue {
	const value = useContext(AnimeInfoFormContext);
	if (!value) {
		throw new Error("useAnimeInfoForm must be used inside AnimeInfoBody");
	}
	return value;
}

/** Form values with the open editor's draft left out (the value it had before editing). */
export function committedValues(values: AnimeInfoFormInput, editing: EditField | null, editBefore: unknown): AnimeInfoFormInput {
	return editing ? { ...values, [editing]: editBefore } : values;
}

/** Fields that differ from the saved baseline. */
export function dirtyFields(values: AnimeInfoFormInput, defaults: AnimeInfoFormInput): Array<keyof AnimeInfoFormInput> {
	return (Object.keys(defaults) as Array<keyof AnimeInfoFormInput>).filter((key) => !Object.is(values[key], defaults[key]));
}

/** Newer saved values (a sync, the tracker) reach an open form: fields without an edit follow them, edits stay. */
export function followSaved(form: AnimeInfoFormContextValue["form"], defaults: AnimeInfoFormInput, saved: AnimeInfoFormInput): void {
	const edits = dirtyFields(form.state.values, defaults).map((key) => [key, form.state.values[key]] as const);
	form.reset(saved);
	for (const [key, value] of edits) {
		form.setFieldValue(key, value as never);
	}
}

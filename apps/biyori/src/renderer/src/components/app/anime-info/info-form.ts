import { revalidateLogic, useForm } from "@tanstack/react-form";
import { createContext, useContext } from "react";
import { type AnimeInfoFormInput, type AnimeInfoFormValues, animeInfoFormSchema } from "@/lib/schemas/anime-list-entry";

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
};

export const AnimeInfoFormContext = createContext<AnimeInfoFormContextValue | null>(null);

export function useAnimeInfoForm(): AnimeInfoFormContextValue {
	const value = useContext(AnimeInfoFormContext);
	if (!value) {
		throw new Error("useAnimeInfoForm must be used inside AnimeInfoBody");
	}
	return value;
}

/** Fields that differ from the saved baseline. */
export function dirtyFields(values: AnimeInfoFormInput, defaults: AnimeInfoFormInput): Array<keyof AnimeInfoFormInput> {
	return (Object.keys(defaults) as Array<keyof AnimeInfoFormInput>).filter((key) => !Object.is(values[key], defaults[key]));
}

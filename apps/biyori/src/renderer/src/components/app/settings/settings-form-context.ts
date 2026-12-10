import { type DeepKeys, revalidateLogic, useForm } from "@tanstack/react-form";
import { type ChangeEvent, createContext, useContext } from "react";
import { type SettingsFormInput, type SettingsFormValues, settingsFormSchema } from "@/lib/schemas/app-settings";

/** handleSubmit carries the save callbacks so useSettingsSave can resolve true/false from one submit. */
type SettingsSubmitMeta = {
	onValid?: (values: SettingsFormValues) => Promise<void>;
	onInvalid?: (values: SettingsFormInput) => void;
};

export function useSettingsFormApi(defaultValues: SettingsFormInput) {
	return useForm({
		defaultValues,
		// RHF-like: validate on save, then re-validate on every change
		validationLogic: revalidateLogic(),
		validators: { onDynamic: settingsFormSchema },
		onSubmitMeta: {} as SettingsSubmitMeta,
		onSubmit: ({ value, meta }) => meta.onValid?.(settingsFormSchema.parse(value)),
		onSubmitInvalid: ({ value, meta }) => {
			meta.onInvalid?.(value);
		},
	});
}

export type SettingsFormApi = ReturnType<typeof useSettingsFormApi>;
export type SettingsFieldName = DeepKeys<SettingsFormInput>;

type SettingsFormContextValue = {
	form: SettingsFormApi;
	/** baseline for dirty checks; TanStack's options.defaultValues is not reactive */
	defaultValues: SettingsFormInput;
	/** makes `values` the new saved baseline */
	resetTo: (values: SettingsFormInput) => void;
	serverError: string | null;
	setServerError: (message: string | null) => void;
};

export const SettingsFormContext = createContext<SettingsFormContextValue | null>(null);

export function useSettingsForm(): SettingsFormContextValue {
	const value = useContext(SettingsFormContext);
	if (!value) {
		throw new Error("useSettingsForm must be used inside SettingsForm");
	}
	return value;
}

type InputField<T> = {
	name: string;
	state: { value: unknown };
	handleChange: (value: T) => void;
	handleBlur: () => void;
};

/** register()-style props for text inputs and textareas */
export function textInputProps(field: InputField<string>) {
	return {
		name: field.name,
		value: typeof field.state.value === "string" ? field.state.value : "",
		onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
			field.handleChange(event.target.value);
		},
		onBlur: field.handleBlur,
	};
}

/** register(valueAsNumber)-style props: an empty box stays NaN so the schema reports it */
export function numberInputProps(field: InputField<number>) {
	return {
		name: field.name,
		value: typeof field.state.value === "number" && Number.isFinite(field.state.value) ? field.state.value : "",
		onChange: (event: ChangeEvent<HTMLInputElement>) => {
			field.handleChange(event.target.valueAsNumber);
		},
		onBlur: field.handleBlur,
	};
}

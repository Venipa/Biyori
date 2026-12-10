import type { ChangeEvent } from "react";

export type InputField<T> = {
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

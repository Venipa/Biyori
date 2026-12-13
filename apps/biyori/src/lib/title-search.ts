// kana voicing marks (U+3099/U+309A) stay: が is not か
const MARKS = /[^\P{M}\u3099\u309A]+/gu;
const NON_WORD = /[^\p{L}\p{N}]+/gu;

/** Lowercase, strip accents, punctuation to single spaces: "Pokémon: Re-Zero!" -> "pokemon re zero". */
export function foldText(value: string): string {
	return value.normalize("NFKD").replace(MARKS, "").toLowerCase().replace(NON_WORD, " ").trim();
}

/** Folded and space-free, so "rezero" meets "Re:Zero". */
export function compactText(value: string): string {
	return foldText(value).replaceAll(" ", "");
}

export function textIncludes(haystack: string, needle: string): boolean {
	const folded = foldText(needle);
	return foldText(haystack).includes(folded) || compactText(haystack).includes(folded.replaceAll(" ", ""));
}

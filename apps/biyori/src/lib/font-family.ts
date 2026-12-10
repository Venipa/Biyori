/** CSS font-family value for one installed family: quoted, with \\ and " escaped. */
export function cssFontFamily(name: string): string {
	return `"${name.replace(/[\\"]/g, "\\$&")}"`;
}

/** Unique family names, sorted, without hidden "."-prefixed system families. */
export function fontFamilies(fonts: readonly { family: string }[]): string[] {
	return [...new Set(fonts.map((font) => font.family))].filter((family) => family && !family.startsWith(".")).sort((a, b) => a.localeCompare(b));
}

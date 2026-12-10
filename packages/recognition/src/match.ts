const SPACE_PUNCT = /[^\p{L}\p{N}]+/gu;
const TV_SUFFIX = /\(tv\)/gi;
// mirrors hana identify.rs LATIN_FOLD/push_folded; an explicit table, as NFKD would also strip kana dakuten
const CHAR_FOLD = new Map<string, string>([
	["ō", "ou"],
	["ū", "uu"],
	["@", "a"],
	["×", "x"],
	["&", " and "],
	...[
		["àáâãäåāăą", "a"],
		["çćĉċč", "c"],
		["ďđ", "d"],
		["èéêëēĕėęě", "e"],
		["ĝğġģ", "g"],
		["ĥħ", "h"],
		["ìíîïĩīĭįı", "i"],
		["ĵ", "j"],
		["ķ", "k"],
		["ĺļľłŀ", "l"],
		["ñńņňŉ", "n"],
		["òóôõöøŏő", "o"],
		["ŕŗř", "r"],
		["śŝşš", "s"],
		["ţťŧ", "t"],
		["ùúûüũŭůűų", "u"],
		["ŵ", "w"],
		["ýÿŷ", "y"],
		["źżž", "z"],
	].flatMap(([from, to]) => [...from].map((ch): [string, string] => [ch, to])),
]);

export function normalizeTitle(value: string): string {
	let folded = "";
	for (const ch of value.replace(TV_SUFFIX, " ").toLowerCase()) {
		folded += CHAR_FOLD.get(ch) ?? ch;
	}
	return folded.replace(SPACE_PUNCT, " ").trim();
}

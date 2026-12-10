import { extendTitle } from "./extend-title";
import type { TitleCandidate, TitleParts } from "./types";

const SPACE_PUNCT = /[^\p{L}\p{N}]+/gu;
const STRIP_PUNCT = /[^\p{L}\p{N}]+/gu;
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
// Taiga's roman numerals (whole words, I and X skipped) and ordinal words
const LOOKUP_WORD = new Map<string, string>([
	["ii", "2"],
	["iii", "3"],
	["iv", "4"],
	["v", "5"],
	["vi", "6"],
	["vii", "7"],
	["viii", "8"],
	["ix", "9"],
	["xi", "11"],
	["xii", "12"],
	["xiii", "13"],
	["first", "1st"],
	["second", "2nd"],
	["third", "3rd"],
	["fourth", "4th"],
	["fifth", "5th"],
	["sixth", "6th"],
	["seventh", "7th"],
	["eighth", "8th"],
	["ninth", "9th"],
]);
const SEASON_PHRASE = /\b(?:(\d+)(?:st|nd|rd|th) season|season (\d+)|series (\d+)|s(\d+))\b/g;
const STRIP_SEASON = /\b(?:\d+(?:st|nd|rd|th)\s+season|season\s+\d+|series\s+\d+|s\d+)\b/g;
const SEASON_IN_NAME = /\b(?:(\d+)(?:st|nd|rd|th)\s+season|(?:season|series)\s+(\d+)|s(\d{1,2}))\b/;
const EXTRA_SEASON = /^(season \d+|\d+th season|s\d+)$/;
const YEAR_SUFFIX = /^\d{4}$/;

const lookupCache = new Map<string, string>();

export function normalizeTitle(value: string): string {
	let folded = "";
	for (const ch of value.replace(TV_SUFFIX, " ").toLowerCase()) {
		folded += CHAR_FOLD.get(ch) ?? ch;
	}
	return folded.replace(SPACE_PUNCT, " ").trim();
}

/** Drops "the" / "the animation" and maps roman numerals and ordinal words, like Taiga's normalize. */
function lookupWords(spaced: string): string {
	const words = spaced.split(" ");
	const out: string[] = [];
	for (let index = 0; index < words.length; index += 1) {
		const word = words[index];
		if (word === "the") {
			if (words[index + 1] === "animation") {
				index += 1;
			}
			continue;
		}
		out.push(LOOKUP_WORD.get(word) ?? word);
	}
	return out.join(" ");
}

export function normalizeForLookup(value: string): string {
	const cached = lookupCache.get(value);
	if (cached !== undefined) {
		return cached;
	}
	const key = lookupWords(normalizeTitle(value))
		.replace(SEASON_PHRASE, (_all, nth, season, series, short) => nth ?? season ?? series ?? short)
		.replace(STRIP_PUNCT, "");
	lookupCache.set(value, key);
	return key;
}

function stripSeason(value: string): string {
	return value.replace(STRIP_SEASON, "").replace(/\s+/g, " ").trim();
}

export function seasonFromNames(names: string[]): number | null {
	for (const name of names) {
		const match = name.match(SEASON_IN_NAME);
		if (match) {
			return Number(match[1] ?? match[2] ?? match[3]);
		}
	}
	return null;
}

function dice(left: string, right: string): number {
	if (!left || !right) {
		return 0;
	}
	if (left === right) {
		return 1;
	}
	if (left.length < 2 || right.length < 2) {
		return 0;
	}
	const grams = new Set<string>();
	for (let i = 0; i < right.length - 1; i += 1) {
		grams.add(right.slice(i, i + 2));
	}
	let hits = 0;
	for (let i = 0; i < left.length - 1; i += 1) {
		if (grams.has(left.slice(i, i + 2))) {
			hits += 1;
		}
	}
	return (2 * hits) / (left.length - 1 + grams.size);
}

function lengthRatio(left: string, right: string): number {
	const max = Math.max(left.length, right.length);
	return max === 0 ? 0 : Math.min(left.length, right.length) / max;
}

function nameScore(name: string, needle: string, needleKey: string): number {
	if (name === needle || normalizeForLookup(name) === needleKey) {
		return 1;
	}
	const baseName = stripSeason(name);
	const baseNeedle = stripSeason(needle);
	if (baseName && baseNeedle && normalizeForLookup(baseName) === normalizeForLookup(baseNeedle)) {
		return 0.92;
	}
	if (name.includes(needle)) {
		return lengthRatio(name, needle);
	}
	if (needle.includes(name)) {
		const extra = needle.slice(needle.indexOf(name) + name.length).trim();
		if (YEAR_SUFFIX.test(extra)) {
			return 0.92;
		}
		return EXTRA_SEASON.test(extra) ? 0.35 : lengthRatio(name, needle) * 0.9;
	}
	return dice(baseName || name, baseNeedle || needle);
}

function scoreCandidate<T extends TitleCandidate>(candidate: T, needle: string, needleKey: string, season?: number | null): number {
	let score = 0;
	for (const name of candidate.names) {
		score = Math.max(score, nameScore(name, needle, needleKey));
	}
	if (season == null || season <= 1) {
		return score;
	}
	const listed = seasonFromNames(candidate.names);
	if (listed === season) {
		return score + 0.12;
	}
	if (listed != null) {
		return score - 0.35;
	}
	return score >= 0.7 ? score - 0.2 : score;
}

const SIMILAR_FLOOR = 0.25;
const SIMILAR_LIMIT = 10;

export type RankedTitle<T extends TitleCandidate> = {
	candidate: T;
	score: number;
};

export function rankTitles<T extends TitleCandidate>(query: string, candidates: T[], season?: number | null, limit = SIMILAR_LIMIT): RankedTitle<T>[] {
	const needle = normalizeTitle(query);
	if (!needle) {
		return [];
	}
	const lookupKey = normalizeForLookup(query);
	const ranked: RankedTitle<T>[] = [];
	for (const candidate of candidates) {
		const score = scoreCandidate(candidate, needle, lookupKey, season);
		if (score >= SIMILAR_FLOOR) {
			ranked.push({ candidate, score });
		}
	}
	ranked.sort((left, right) => right.score - left.score);
	return ranked.slice(0, limit);
}

export function rankParsed<T extends TitleCandidate>(parsed: TitleParts, candidates: T[]): RankedTitle<T>[] {
	return rankTitles(extendTitle(parsed), candidates, parsed.season);
}

import { longestContainingFolder, normalizeFolderPath } from "./folder-path";

function escapeText(text: string): string {
	return text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");
}

/** One shell-style pattern: `*` and `?` also cross folders, `[ab]` is a set and `[[]` a literal bracket. */
function patternSource(pattern: string): string {
	let source = "";
	for (let index = 0; index < pattern.length; index++) {
		const char = pattern[index] ?? "";
		if (char === "*") {
			source += ".*";
			continue;
		}
		if (char === "?") {
			source += ".";
			continue;
		}
		if (char === "[") {
			const negated = pattern[index + 1] === "!";
			const start = index + (negated ? 2 : 1);
			// a "]" right after the opening bracket belongs to the set
			const end = pattern.indexOf("]", start + 1);
			if (end > 0) {
				const set = pattern.slice(start, end).replace(/[\\^[\]]/g, "\\$&");
				source += `[${negated ? "^" : ""}${set}]`;
				index = end;
				continue;
			}
		}
		source += escapeText(char);
	}
	return source;
}

function compile(patterns: readonly string[]): RegExp | null {
	if (patterns.length === 0) {
		return null;
	}
	try {
		return new RegExp(`^(?:${patterns.map(patternSource).join("|")})$`, "s");
	} catch {
		// one bad set such as "[z-a]" must not switch off the other lines
		const valid = patterns.filter((pattern) => {
			try {
				return Boolean(new RegExp(patternSource(pattern)));
			} catch {
				return false;
			}
		});
		return valid.length < patterns.length ? compile(valid) : null;
	}
}

let cached: { text: string; name: RegExp | null; path: RegExp | null } | null = null;

/**
 * Same rules as a .plexignore: one pattern per line, "#" starts a comment, upper and lower case differ.
 * A pattern without a slash is checked against the file name, one with a slash against the path inside the library folder.
 * On top of that "Extras/" means a folder of that name anywhere.
 */
function compiled(text: string) {
	if (cached?.text !== text) {
		const lines = text
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter((line) => line && !line.startsWith("#"));
		const paths = lines.filter((line) => line.includes("/")).flatMap((line) => (line.endsWith("/") ? [`${line}*`, `*/${line}*`] : [line.replace(/^\//, "")]));
		cached = { text, name: compile(lines.filter((line) => !line.includes("/"))), path: compile(paths) };
	}
	return cached;
}

/** Whether a library file is left out by the user's ignore patterns. */
export function isIgnoredFile(path: string, roots: readonly string[], text: string): boolean {
	const { name, path: inFolder } = compiled(text);
	if (!name && !inFolder) {
		return false;
	}
	const full = path.replaceAll("\\", "/");
	if (name?.test(full.slice(full.lastIndexOf("/") + 1))) {
		return true;
	}
	const root = longestContainingFolder(path, roots);
	if (!inFolder || !root) {
		return false;
	}
	return inFolder.test(full.slice(normalizeFolderPath(root).length).replace(/^\/+/, ""));
}

export function normalizeFolderPath(path: string): string {
	const trimmed = path.trim();
	if (trimmed.length === 0) {
		return "";
	}
	if (/^[a-zA-Z]:[\\/]$/.test(trimmed) || trimmed === "/") {
		return trimmed;
	}
	return trimmed.replace(/[\\/]+$/, "");
}

/** Windows long-path forms as players report them (mpv.net: "\\\\?\\Z:\\anime\\x.mkv"; also "\\\\?\\UNC\\nas\\share" and "\\\\.\\D:\\x"). */
function withoutLongPathPrefix(path: string): string {
	if (/^[\\/]{2}[?.][\\/]unc[\\/]/i.test(path)) {
		return `\\\\${path.slice(8)}`;
	}
	return path.replace(/^[\\/]{2}[?.][\\/]/, "");
}

/** One spelling per path, for comparing many paths through a Set or Map; `sameFolderPath` compares two. */
export function foldPath(path: string): string {
	return normalizeFolderPath(withoutLongPathPrefix(path.trim())).replaceAll("/", "\\").toLowerCase();
}

export function sameFolderPath(left: string, right: string): boolean {
	return foldPath(left) === foldPath(right);
}

export function folderPathExists(folders: ReadonlyArray<{ path: string }>, path: string): boolean {
	return folders.some((folder) => sameFolderPath(folder.path, path));
}

export function folderDisplayName(path: string): string {
	const normalized = normalizeFolderPath(path);
	const parts = normalized.split(/[\\/]/).filter(Boolean);
	return parts.at(-1) ?? normalized;
}

export function isPathInsideFolder(filePath: string, folderPath: string): boolean {
	const file = foldPath(filePath);
	const folder = foldPath(folderPath);
	if (file === folder) {
		return true;
	}
	const prefix = folder.endsWith("\\") ? folder : `${folder}\\`;
	return file.startsWith(prefix);
}

/** The subfolder of `root` a file is in, however deep; null for a file directly in `root`. */
export function topSubfolder(root: string, filePath: string): string | null {
	const base = normalizeFolderPath(root).replace(/[\\/]$/, "");
	const [name, ...rest] = filePath.slice(base.length + 1).split(/[\\/]/);
	return isPathInsideFolder(filePath, root) && rest.length > 0 ? filePath.slice(0, base.length + 1 + (name ?? "").length) : null;
}

/** Checks many paths against the same folders: looks up each parent instead of comparing with every folder. */
export function insideAnyFolder(folders: Iterable<string>): (path: string) => boolean {
	// "D:\\" keeps its separator when folded, a parent cut from a path has none
	const known = new Set([...folders].map((folder) => foldPath(folder).replace(/\\$/, "")));
	return (path) => {
		let folder = foldPath(path);
		while (!known.has(folder)) {
			const cut = folder.lastIndexOf("\\");
			if (known.size === 0 || cut < 0) {
				return false;
			}
			folder = folder.slice(0, cut);
		}
		return true;
	};
}

/** Longest library root that contains the path. Nested roots win. */
export function longestContainingFolder(filePath: string, folders: readonly string[]): string | null {
	let best: string | null = null;
	let bestLen = -1;
	for (const folder of folders) {
		if (!isPathInsideFolder(filePath, folder)) {
			continue;
		}
		const len = foldPath(folder).length;
		if (len > bestLen) {
			best = folder;
			bestLen = len;
		}
	}
	return best;
}

/** Taiga's "ignore files outside library folders": a player with no file path, or no library folders set, is never ignored. */
export function libraryAllows(filePath: string | null, folders: readonly string[], enabled: boolean): boolean {
	if (!enabled || !filePath || folders.length === 0) {
		return true;
	}
	return folders.some((folder) => isPathInsideFolder(filePath, folder));
}

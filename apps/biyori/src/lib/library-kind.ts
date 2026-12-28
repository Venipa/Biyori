import { longestContainingFolder, sameFolderPath } from "./folder-path";

export const LIBRARY_KINDS = ["series", "movies"] as const;
/** series: each subfolder is one anime. movies: each file is its own title, whatever subfolder it is in. */
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

type LibraryFolder = { path: string; kind?: LibraryKind };

export function libraryKindOf(root: string, folders: readonly LibraryFolder[]): LibraryKind {
	return folders.find((folder) => sameFolderPath(folder.path, root))?.kind ?? "series";
}

/** Whether the path belongs to a Movies folder, where no anime may claim a whole subfolder. Nested library folders win. */
export function isInMoviesFolder(path: string, folders: readonly LibraryFolder[]): boolean {
	const root = longestContainingFolder(
		path,
		folders.map((folder) => folder.path),
	);
	return root != null && libraryKindOf(root, folders) === "movies";
}

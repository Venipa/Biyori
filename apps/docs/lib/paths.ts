/** Site root when deployed under a subdirectory (e.g. GitHub Pages `/biyori`). */
export const basePath = __DOCS__.basePath;

/** Prefix a public/static asset path with the site base path (plain `<img>` / `<link>` do not get it from the router). */
export function assetPath(path: string): string {
	if (typeof path !== "string" || path.length === 0) {
		return basePath || "/";
	}
	const normalized = path.startsWith("/") ? path : `/${path}`;
	return `${basePath}${normalized}`;
}

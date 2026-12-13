import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function isAllowedRendererUrl(url: string, rendererUrl = process.env.ELECTRON_RENDERER_URL, rendererFile = join(__dirname, "../renderer/index.html")): boolean {
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	if (rendererUrl) {
		try {
			return parsed.origin === new URL(rendererUrl).origin;
		} catch {
			return false;
		}
	}
	if (parsed.protocol !== "file:") {
		return false;
	}
	// only the app's own page: any other index.html on disk would get the app bridge
	const own = (value: string) => decodeURIComponent(value).replaceAll("\\", "/").toLowerCase();
	return own(parsed.pathname) === own(pathToFileURL(rendererFile).pathname);
}

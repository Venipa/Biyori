export function resolveRendererRoutePath(input: { hash: string; to: string | null; start?: string }): string {
	const hash = input.hash.replace(/^#/, "");
	if (hash) {
		return hash.startsWith("/") ? hash : `/${hash}`;
	}
	const raw = input.to || input.start || "/app/anime-list";
	return raw.startsWith("/") ? raw : `/${raw}`;
}

export function rendererRoutePath(): string {
	return resolveRendererRoutePath({
		hash: window.location.hash,
		to: new URLSearchParams(window.location.search).get("to"),
		start: window.__BIYORI_START__,
	});
}

export function seedRendererHash(): void {
	if (window.location.hash.replace(/^#/, "")) {
		return;
	}
	// replace, not `location.hash =`: that pushed a second entry under the first page, so the mouse Back button
	// left the app's first page for a blank one while the titlebar Back (router index 0) showed disabled
	const path = resolveRendererRoutePath({
		hash: "",
		to: new URLSearchParams(window.location.search).get("to"),
		start: window.__BIYORI_START__,
	});
	window.history.replaceState(window.history.state, "", `#${path}`);
}

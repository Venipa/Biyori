/** The last app page (not settings) the user was on: the settings back button and titles opened from settings return there. */
let lastAppHref = "/app/now-playing";

export function rememberAppHref(href: string): void {
	lastAppHref = href;
}

export function getLastAppHref(): string {
	return lastAppHref;
}

/** The last app page with ?id= set, so the title page opens there (it reads the id from the address). */
export function lastAppHrefWithTitle(id: number, manga: boolean): string {
	const [path, query = ""] = lastAppHref.split("?");
	const params = new URLSearchParams(query);
	params.delete("infoTab");
	params.delete("type");
	params.set("id", String(id));
	if (manga) {
		params.set("type", "manga");
	}
	return `${path}?${params.toString()}`;
}

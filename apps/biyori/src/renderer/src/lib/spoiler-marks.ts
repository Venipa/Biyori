export const SPOILER_START = "spoiler";
export const SPOILER_END = "/spoiler";

/**
 * AniList wraps a spoiler's raw text, so it can open in one paragraph and close in another; an HTML parser ends it with the first one
 * and shows the rest. Comments stay where they are, so they mark both ends. An unclosed spoiler hides everything after it.
 */
export function markSpoilers(html: string): string {
	let marked = "";
	let at = 0;
	// spans open since the spoiler began, itself included
	let open = 0;
	for (const match of html.matchAll(/<span\b[^>]*>|<\/span\s*>/gi)) {
		const [tag] = match;
		const closing = tag.startsWith("</");
		marked += html.slice(at, match.index);
		at = match.index + tag.length;
		if (open === 0) {
			const starts = !closing && tag.includes("markdown_spoiler");
			open = starts ? 1 : 0;
			marked += starts ? `<!--${SPOILER_START}-->` : tag;
			continue;
		}
		open += closing ? -1 : 1;
		marked += open === 0 ? `<!--${SPOILER_END}-->` : tag;
	}
	marked += html.slice(at);
	// now and then it escapes a whole post, its own spoiler tags included
	marked = marked.replace(/&lt;span class='markdown_spoiler'&gt;&lt;span&gt;([\s\S]*?)&lt;\/span&gt;&lt;\/span&gt;/g, `<!--${SPOILER_START}-->$1<!--${SPOILER_END}-->`);
	// AniList leaves its own syntax untouched inside raw HTML; only a closed pair counts, "yay~!" is just text
	return marked.replace(/~!([\s\S]*?)!~/g, (_, text: string) => (text.trim() ? `<!--${SPOILER_START}-->${text}<!--${SPOILER_END}-->` : ""));
}

import { useTranslation } from "@biyori/translations/react";
import { createContext, createElement, type ReactNode, useContext, useMemo, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { isHttpUrl } from "@/lib/http-url";
import { markSpoilers, SPOILER_END, SPOILER_START } from "@/mainview/lib/spoiler-marks";
import { cn } from "@/mainview/lib/utils";

// AniList bodies are written by strangers: elements are rebuilt from this allowlist, no attribute is ever copied over
const MAX_DEPTH = 40;
const DROPPED = new Set(["script", "style", "iframe", "object", "embed", "form", "svg", "math", "template", "noscript", "textarea", "select"]);
const BLOCK = new Set(["p", "br", "div", "center", "blockquote", "ul", "ol", "li", "hr", "pre", "h1", "h2", "h3", "h4", "h5", "h6"]);
const HEADING = "mt-[1.4em] mb-[0.5em] text-[1.214rem] leading-snug font-semibold text-foreground";
const TAGS: Record<string, string | undefined> = {
	p: "my-[1em]",
	br: undefined,
	strong: "font-semibold text-foreground",
	b: "font-semibold text-foreground",
	em: "italic",
	i: "italic",
	del: "line-through",
	s: "line-through",
	strike: "line-through",
	h1: HEADING,
	h2: HEADING,
	h3: HEADING,
	h4: HEADING,
	h5: HEADING,
	h6: HEADING,
	blockquote: "my-[1em] border-l-2 pl-3 text-muted-foreground",
	ul: "my-[1em] list-disc pl-5",
	ol: "my-[1em] list-decimal pl-5",
	li: "my-1",
	hr: "my-3 border-border",
	pre: "my-[1em] rounded-md bg-muted p-2 font-mono text-[0.86em] whitespace-pre-wrap",
	code: "font-mono text-[0.9em]",
	div: undefined,
};

const Revealed = createContext<{ ids: ReadonlySet<number>; toggle: (id: number) => void }>({ ids: new Set(), toggle: () => undefined });

/** `spoilers` are the ones the link touches: until all are uncovered it has no address, so nothing opens or shows it. */
function Link({ href, spoilers = [], children }: { href: string; spoilers?: number[]; children: ReactNode }) {
	const { ids } = useContext(Revealed);
	const covered = spoilers.some((id) => !ids.has(id));
	const open = (event: { preventDefault: () => void }) => {
		event.preventDefault();
		void desktopRpc.request.openExternal({ url: href });
	};
	// stays an <a> while covered: swapping the element would remount the spoiler control inside and drop its focus
	return (
		<a
			href={covered ? undefined : href}
			title={covered ? undefined : href}
			className={cn("text-primary", !covered && "underline decoration-muted-foreground/60 underline-offset-2 hover:decoration-current")}
			onClick={covered ? undefined : open}
			onAuxClick={(event) => !covered && event.button === 1 && open(event)}>
			{children}
		</a>
	);
}

/** Part of a spoiler. The `lead` part carries the only control the keyboard reaches; the others take the mouse. */
function Covered({ id, lead, media, children }: { id: number; lead: boolean; media: boolean; children: ReactNode }) {
	const { t } = useTranslation();
	const { ids, toggle } = useContext(Revealed);
	const shown = ids.has(id);
	// the wrapper is a mouse target only; the keyboard uses the control inside
	return (
		<span
			className={cn(
				"rounded-sm box-decoration-clone has-[>[data-spoiler]:focus-visible]:outline-2 has-[>[data-spoiler]:focus-visible]:outline-ring",
				!shown && "cursor-pointer bg-foreground/30 select-none hover:bg-foreground/20 dark:hover:bg-foreground/40",
				shown && !media && "bg-muted",
				// the line's own background would not fill a box, so covered media makes the wrapper the box
				!shown && media && "inline-block rounded-md align-middle",
			)}
			onClick={(event) => {
				const target = event.target as Element;
				// uncovered, a link opens and selected text stays
				if (shown && !target.closest("[data-spoiler]") && (target.closest("a[href]") || window.getSelection()?.isCollapsed === false)) {
					return;
				}
				// a spoiler can sit inside a link
				event.preventDefault();
				event.stopPropagation();
				toggle(id);
			}}>
			{lead && (
				<span
					data-spoiler=''
					role='button'
					tabIndex={0}
					aria-expanded={shown}
					aria-label={shown ? t("community.hideSpoiler") : t("community.showSpoiler")}
					onKeyDown={(event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							event.stopPropagation();
							toggle(id);
						}
					}}
				/>
			)}
			{media ? (
				shown ? (
					children
				) : (
					<span className='block h-16 w-28' />
				)
			) : (
				// visibility, not colour: it also keeps emoji hidden and the words out of the accessibility tree and the clipboard
				<span className={shown ? undefined : "invisible"}>{children}</span>
			)}
		</span>
	);
}

/** Where the walk is: `depth` > 0 inside spoiler number `id`; `lead` is the last one given its control. */
type Spoilers = { depth: number; id: number; lead: number };

/** Steps in or out of a spoiler when `node` is one of its marks. */
function readMark(node: Node, spoilers: Spoilers): "start" | "end" | null {
	if (node.nodeType !== 8) {
		return null;
	}
	if (node.nodeValue === SPOILER_START) {
		spoilers.depth++;
		if (spoilers.depth === 1) {
			spoilers.id++;
			return "start";
		}
	} else if (node.nodeValue === SPOILER_END && spoilers.depth > 0) {
		spoilers.depth--;
		return "end";
	}
	return null;
}

function externalLink(url: string | null | undefined, key: number): ReactNode {
	return url && isHttpUrl(url) ? (
		<Link key={key} href={url}>
			{url}
		</Link>
	) : null;
}

function convertChildren(node: Node, depth: number, spoilers: Spoilers): ReactNode[] {
	return Array.from(node.childNodes, (child, index) => convert(child, index, depth + 1, spoilers));
}

const isMedia = (element: Element) => element.localName === "img" || element.localName === "video" || (element.localName === "div" && element.classList.contains("youtube"));

/** Text and media are covered one piece at a time, so paragraphs and lists keep their shape. */
function convert(node: Node, key: number, depth: number, spoilers: Spoilers): ReactNode {
	readMark(node, spoilers);
	const content = convertNode(node, key, depth, spoilers);
	const media = node.nodeType === 1 && isMedia(node as Element);
	// whitespace has nothing to hide, and a span is not allowed between list items
	if (spoilers.depth === 0 || content === null || !(media || (node.nodeType === 3 && node.textContent?.trim()))) {
		return content;
	}
	const lead = spoilers.lead !== spoilers.id;
	spoilers.lead = spoilers.id;
	return (
		<Covered key={key} id={spoilers.id} lead={lead} media={media}>
			{content}
		</Covered>
	);
}

function convertNode(node: Node, key: number, depth: number, spoilers: Spoilers): ReactNode {
	if (node.nodeType === 3) {
		return node.textContent;
	}
	if (node.nodeType !== 1 || depth > MAX_DEPTH) {
		return null;
	}
	const element = node as Element;
	const tag = element.localName;
	if (DROPPED.has(tag)) {
		return null;
	}
	if (tag === "video") {
		return externalLink(element.getAttribute("src") ?? element.querySelector("source")?.getAttribute("src"), key);
	}
	if (tag === "div" && element.classList.contains("youtube")) {
		// AniList puts either the whole video URL or the bare video id in the id attribute
		const id = element.getAttribute("id");
		return id ? externalLink(isHttpUrl(id) ? id : `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`, key) : null;
	}
	if (tag === "img") {
		const src = element.getAttribute("src") ?? "";
		if (!src.startsWith("https://")) {
			return null;
		}
		const width = /^(\d+)(%?)$/.exec(element.getAttribute("width") ?? "");
		return (
			<img
				key={key}
				src={src}
				alt=''
				loading='lazy'
				referrerPolicy='no-referrer'
				className='inline-block h-auto max-h-96 max-w-full rounded-md object-contain align-middle'
				style={width ? { maxWidth: `min(100%, ${width[1]}${width[2] || "px"})` } : undefined}
			/>
		);
	}
	const first = spoilers.depth > 0 ? spoilers.id : spoilers.id + 1;
	const children = convertChildren(element, depth, spoilers);
	if (tag === "a") {
		const href = element.getAttribute("href") ?? "";
		const touched = Array.from({ length: spoilers.id - first + 1 }, (_, index) => first + index);
		return isHttpUrl(href) ? (
			<Link key={key} href={href} spoilers={touched}>
				{children}
			</Link>
		) : (
			<span key={key}>{children}</span>
		);
	}
	if (tag === "center") {
		return (
			<div key={key} className='text-center'>
				{children}
			</div>
		);
	}
	if (Object.hasOwn(TAGS, tag)) {
		return createElement(tag, { key, className: TAGS[tag] }, tag === "br" || tag === "hr" ? undefined : children);
	}
	return <span key={key}>{children}</span>;
}

const parseBody = (html: string) => new DOMParser().parseFromString(markSpoilers(html), "text/html").body;

export function CommunityHtml({ html, className }: { html: string; className?: string }) {
	const content = useMemo(() => convertChildren(parseBody(html), 0, { depth: 0, id: 0, lead: 0 }), [html]);
	const [ids, setIds] = useState<ReadonlySet<number>>(new Set());
	const revealed = useMemo(
		() => ({ ids, toggle: (id: number) => setIds((current) => new Set(current.has(id) ? [...current].filter((shown) => shown !== id) : [...current, id])) }),
		[ids],
	);
	return (
		<Revealed value={revealed}>
			<div className={cn("min-w-0 text-[1.071rem] leading-[1.7] text-foreground/90 wrap-anywhere [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", className)}>{content}</div>
		</Revealed>
	);
}

/** Plain text for card previews; spoilers are left out entirely. */
export function htmlExcerpt(html: string, max: number): string {
	const parts: string[] = [];
	const spoilers: Spoilers = { depth: 0, id: 0, lead: 0 };
	const walk = (node: Node, depth: number) => {
		readMark(node, spoilers);
		if (node.nodeType === 3) {
			parts.push(spoilers.depth > 0 ? "" : (node.textContent ?? ""));
			return;
		}
		if (node.nodeType !== 1 || depth > MAX_DEPTH) {
			return;
		}
		const element = node as Element;
		const tag = element.localName;
		if (DROPPED.has(tag) || tag === "video") {
			return;
		}
		const gap = BLOCK.has(tag) ? " " : "";
		parts.push(gap);
		for (const child of element.childNodes) {
			walk(child, depth + 1);
		}
		parts.push(gap);
	};
	walk(parseBody(html), 0);
	const text = parts.join("").replace(/\s+/g, " ").trim();
	if (text.length <= max) {
		return text;
	}
	const space = text.lastIndexOf(" ", max);
	return `${text.slice(0, space > 0 ? space : max).trimEnd()}…`;
}

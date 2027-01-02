import type { MouseEvent } from "react";

/** A rounded line height can make text that fits look a pixel too tall. */
const ROUNDING = 1;

/** Handler for text cut off with an ellipsis: on hover the element gets its full text as `title`, but only while some of it is hidden. */
export function titleWhenCut({ currentTarget: element }: MouseEvent<HTMLElement>): void {
	const cut = element.scrollWidth > element.clientWidth + ROUNDING || element.scrollHeight > element.clientHeight + ROUNDING;
	if (cut) {
		element.title = element.textContent;
	} else {
		element.removeAttribute("title");
	}
}

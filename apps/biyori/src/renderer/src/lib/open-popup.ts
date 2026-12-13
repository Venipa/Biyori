const POPUP = "[role=dialog], [role=alertdialog], [role=menu], [role=listbox], [data-slot=select-content]";

/** True while a dialog, menu or select list is showing: it gets Escape before page-level shortcuts do. Closed selects stay mounted hidden, so visibility decides. */
export function isPopupOpen(): boolean {
	return [...document.querySelectorAll<HTMLElement>(POPUP)].some((element) => element.checkVisibility());
}

/** The title page's sections below Overview, in their default order. */
export const TITLE_SECTIONS = ["entry", "recommended", "following", "episodes", "cast", "staff", "stats", "reviews", "threads", "related", "matching"] as const;

export type TitleSectionId = (typeof TITLE_SECTIONS)[number];

/** The stored order with unknown ids dropped. A section it lacks (added by a later version) goes behind the one it follows by default. */
export function orderTitleSections(stored: readonly string[]): TitleSectionId[] {
	const order = [...new Set(stored)].filter((id): id is TitleSectionId => (TITLE_SECTIONS as readonly string[]).includes(id));
	if (order.length === 0) {
		return [...TITLE_SECTIONS];
	}
	TITLE_SECTIONS.forEach((id, index) => {
		if (!order.includes(id)) {
			order.splice(index === 0 ? 0 : order.indexOf(TITLE_SECTIONS[index - 1]) + 1, 0, id);
		}
	});
	return order;
}

/** Empty while the order is the default one, so a changed default still reaches the user. */
export function storedTitleSectionOrder(order: readonly TitleSectionId[]): TitleSectionId[] {
	return order.every((id, index) => id === TITLE_SECTIONS[index]) ? [] : [...order];
}

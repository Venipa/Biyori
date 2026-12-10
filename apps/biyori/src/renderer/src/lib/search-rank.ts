/** How many places a show from your history may move up in search results. */
export const HISTORY_BOOST = 2.5;

/** Keeps the given relevance order, but lets shows from your history jump a couple of places. */
export function rankWithHistory<T extends { id: number }>(items: readonly T[], historyIds: ReadonlySet<number>, boost = HISTORY_BOOST): T[] {
	return items
		.map((item, index) => ({ item, rank: index - (historyIds.has(item.id) ? boost : 0) }))
		.sort((left, right) => left.rank - right.rank)
		.map((entry) => entry.item);
}

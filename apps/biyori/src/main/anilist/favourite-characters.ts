const LIST_MS = 5 * 60_000;
/** AniList's answers can lag behind a change; until then the viewer's own choice counts. */
const CHOICE_MS = 10 * 60_000;

type Entry = { ids: ReadonlySet<number>; loadedAt: number; choices: Map<number, { isFavourite: boolean; at: number }> };

/**
 * The viewer's favourite characters, from the list on their profile. A character's own `isFavourite` stays outdated
 * for a while after a change, and AniList can only toggle: acting on an old state would undo the favourite.
 */
export function createFavouriteCharacters(
	anilist: { load: (userId: number) => Promise<ReadonlySet<number>>; toggle: (id: number) => Promise<unknown> },
	now: () => number = Date.now,
) {
	const users = new Map<number, Entry>();

	/** `fresh` asks AniList again; otherwise the list is kept for a few minutes. */
	async function ids(userId: number, fresh = false): Promise<ReadonlySet<number>> {
		const entry = users.get(userId) ?? { ids: new Set(), loadedAt: Number.NEGATIVE_INFINITY, choices: new Map() };
		users.set(userId, entry);
		if (fresh || now() - entry.loadedAt >= LIST_MS) {
			entry.ids = await anilist.load(userId);
			entry.loadedAt = now();
		}
		const ids = new Set(entry.ids);
		for (const [id, choice] of entry.choices) {
			if (now() - choice.at >= CHOICE_MS) {
				entry.choices.delete(id);
			} else if (choice.isFavourite) {
				ids.add(id);
			} else {
				ids.delete(id);
			}
		}
		return ids;
	}

	return {
		ids,
		async set(userId: number, id: number, isFavourite: boolean): Promise<void> {
			// already so on AniList, maybe changed on its website: a toggle would undo it
			if ((await ids(userId, true)).has(id) !== isFavourite) {
				await anilist.toggle(id);
			}
			users.get(userId)?.choices.set(id, { isFavourite, at: now() });
		},
	};
}

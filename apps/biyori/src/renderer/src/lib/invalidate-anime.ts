import type { trpc } from "@/mainview/trpc";

export type AnimeCacheEvent = "added" | "entrySaved" | "removed" | "watched" | "synced" | "list";

type TrpcUtils = ReturnType<typeof trpc.useUtils>;

export function invalidateAnimeQueries(utils: TrpcUtils, event: AnimeCacheEvent, id?: number): Promise<void> {
	const tasks: Promise<unknown>[] = [utils.anime.list.invalidate(), utils.anime.counts.invalidate(), utils.anime.tagNames.invalidate()];

	if (event === "added" || event === "entrySaved" || event === "removed" || event === "list") {
		tasks.push(utils.anime.listed.invalidate(), utils.anime.airing.invalidate());
	}

	if (event === "added" || event === "entrySaved" || event === "removed") {
		tasks.push(utils.statistics.summary.invalidate());
		// "On my list" on studio and person pages; only marked stale, the change may not have reached AniList yet
		tasks.push(utils.entity.invalidate(undefined, { refetchType: "none" }));
	}

	if (event === "watched" || event === "synced") {
		tasks.push(utils.anime.listed.invalidate(), utils.anime.airing.invalidate());
		tasks.push(utils.history.recentPlays.invalidate(), utils.history.page.invalidate());
		tasks.push(utils.history.latest.invalidate());
		tasks.push(utils.history.queuedCount.invalidate());
		tasks.push(utils.statistics.summary.invalidate());
	}

	if (event === "synced" || event === "list") {
		// a sync can move any title, the open title page included
		tasks.push(utils.anime.byId.invalidate());
	} else if (id != null && (event === "added" || event === "entrySaved" || event === "watched")) {
		// also while its page is closed, so opening it does not show the old entry first
		tasks.push(utils.anime.byId.invalidate({ id }, { refetchType: "all" }));
	}

	return Promise.all(tasks).then(() => undefined);
}

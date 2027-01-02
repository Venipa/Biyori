import type { AiringEpisode } from "@/lib/schemas/airing-episode";
import { airingBlocks, type CalendarShow, nextEpisodes } from "@/mainview/lib/airing-calendar";
import { trpc } from "@/mainview/trpc";

const HOUR = 60 * 60 * 1000;
const WEEK = 7 * 24 * HOUR;

/**
 * Episodes airing in a range. They are loaded in fixed four-week blocks that stay in memory, with a week of room on both sides:
 * moving to the next or an already seen week shows it at once, and Home and the calendar share them. After an hour a block is
 * refreshed behind what is on screen. Where a block is not there yet, or cannot be loaded, the next episode of each title stands in.
 */
export function useAiring(
	range: { from: Date; to: Date },
	shows: readonly CalendarShow[],
	enabled = true,
): { airing: AiringEpisode[]; loading: boolean; failed: boolean; retry: () => void } {
	const blocks = airingBlocks(new Date(range.from.getTime() - WEEK), new Date(range.to.getTime() + WEEK));
	const queries = trpc.useQueries((t) =>
		blocks.map((block) => t.anime.airing(block, { enabled, staleTime: HOUR, gcTime: Number.POSITIVE_INFINITY, retry: false, placeholderData: undefined })),
	);
	// the blocks that are on screen; the others are only loaded ahead
	const shown = blocks.flatMap((block, index) => (block.from < range.to && block.to > range.from ? [{ block, query: queries[index] }] : []));
	const missing = shown.filter(({ query }) => !query.data).map(({ block }) => block);
	const standIns = missing.length > 0 ? nextEpisodes(shows).filter(({ airsAt }) => missing.some((block) => new Date(airsAt) >= block.from && new Date(airsAt) < block.to)) : [];
	return {
		airing: [...queries.flatMap((query) => query.data ?? []), ...standIns],
		loading: shown.some(({ query }) => query.isFetching && !query.data),
		failed: shown.some(({ query }) => query.isError && !query.data),
		retry: () => {
			for (const { query } of shown) {
				if (query.isError) {
					void query.refetch();
				}
			}
		},
	};
}

import { z } from "zod";

/** One episode of a listed title and when it airs (ISO time). */
export type AiringEpisode = { animeId: number; episode: number; airsAt: string };

/** Longest range is the six weeks a month view can show. */
export const airingRangeSchema = z
	.object({ from: z.coerce.date(), to: z.coerce.date() })
	.refine(({ from, to }) => to > from && to.getTime() - from.getTime() <= 43 * 24 * 60 * 60 * 1000, "range");

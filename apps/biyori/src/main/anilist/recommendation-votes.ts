import type { RecommendationRating } from "../../lib/schemas/community";
import { anilistGraphql } from "./client";
import { liveToken } from "./community";
import { RATE_RECOMMENDATION } from "./queries";
import { readAnilistAuth } from "./store";
import { createVoteQueue } from "./vote-queue";

function signedIn() {
	const auth = readAnilistAuth();
	const token = liveToken(auth);
	return auth && token ? { userId: auth.userId, token } : null;
}

/** The app's queue of likes and dislikes, sent as the signed-in account. */
export const recommendationVotes = createVoteQueue({
	userId: () => signedIn()?.userId ?? null,
	send: async (vote) => {
		const { SaveRecommendation: saved } = await anilistGraphql<{ SaveRecommendation: { rating: number | null; userRating: RecommendationRating | null } | null }>({
			query: RATE_RECOMMENDATION,
			variables: vote,
			token: signedIn()?.token,
			refusable: true,
		});
		return saved && { votes: saved.rating ?? 0, userRating: saved.userRating ?? vote.rating };
	},
});

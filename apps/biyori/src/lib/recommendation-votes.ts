import type { CommunityRecommendation, RecommendationRating } from "./schemas/community";

const WORTH: Record<RecommendationRating, number> = { RATE_UP: 1, NO_RATING: 0, RATE_DOWN: -1 };

/** The recommendation as it is once AniList has this vote: the viewer's old vote leaves the count, the new one joins it. */
export function withVote<T extends Pick<CommunityRecommendation, "votes" | "userRating">>(item: T, rating: RecommendationRating): T {
	return { ...item, votes: item.votes - WORTH[item.userRating] + WORTH[rating], userRating: rating };
}

import { z } from "zod";
import type { relatedMediaTypeSchema } from "./related-media";

/** AniList community data on the title page, as the `community` router returns it. Times are unix seconds, scores are 0-100 (0 = no score). */
export type CommunityUser = { id: number; name: string; avatarUrl: string };

export type CommunityPage<T> = { items: T[]; page: number; hasNextPage: boolean };

export const reviewRatingSchema = z.enum(["NO_VOTE", "UP_VOTE", "DOWN_VOTE"]);
export type ReviewRating = z.infer<typeof reviewRatingSchema>;

/** `html` is written by users: render it with CommunityHtml only. */
export type CommunityReview = {
	id: number;
	summary: string;
	html: string;
	score: number;
	rating: number;
	ratingAmount: number;
	userRating: ReviewRating;
	createdAt: number;
	siteUrl: string;
	user: CommunityUser;
};

export type CommunityThread = {
	id: number;
	title: string;
	replyCount: number;
	viewCount: number;
	likeCount: number;
	createdAt: number;
	repliedAt: number | null;
	replyUserName: string | null;
	siteUrl: string;
	user: CommunityUser;
};

export type CommunityThreadDetail = CommunityThread & { html: string; isLiked: boolean; isSubscribed: boolean; isLocked: boolean };

export type CommunityComment = {
	id: number;
	html: string;
	/** AniList markdown, for the editor */
	text: string;
	likeCount: number;
	isLiked: boolean;
	isLocked: boolean;
	/** written by the signed-in account */
	mine: boolean;
	createdAt: number;
	siteUrl: string;
	user: CommunityUser;
	replies: CommunityComment[];
};

export type CommunityFollowing = { id: number; status: string; rewatching: boolean; progress: number; score: number; user: CommunityUser };

export const recommendationRatingSchema = z.enum(["NO_RATING", "RATE_UP", "RATE_DOWN"]);
export type RecommendationRating = z.infer<typeof recommendationRatingSchema>;

/** `id` is the recommended title; `votes` is likes minus dislikes */
export type CommunityRecommendation = {
	id: number;
	mediaType: z.infer<typeof relatedMediaTypeSchema>;
	title: string;
	coverUrl: string;
	format: string;
	votes: number;
	userRating: RecommendationRating;
};

export type CommunityPerson = { id: number; name: string; imageUrl: string };

export type CommunityCharacter = CommunityPerson & {
	role: "MAIN" | "SUPPORTING" | "BACKGROUND" | null;
	/** every language; `note` is AniList's "(young)" and the like */
	voiceActors: (CommunityPerson & { language: string; note: string })[];
};

/** `id` is the credit, not the person: one person can hold several jobs */
export type CommunityStaff = { id: number; role: string; person: CommunityPerson };

export type CommunityStudio = { id: number; name: string; isMain: boolean };

/** What changes rarely: saved for a day. */
export type CommunityOverview = {
	cast: CommunityPage<CommunityCharacter>;
	staff: CommunityPage<CommunityStaff>;
	studios: CommunityStudio[];
	/** ten buckets, 10 to 100 */
	scores: { score: number; count: number }[];
	/** `status` is the app's list status ("Currently watching"), in STATUS_ORDER */
	statuses: { status: string; count: number }[];
};

/** What people keep changing: a saved copy shows until the current one is here. */
export type CommunitySocial = {
	reviews: CommunityPage<CommunityReview>;
	threads: CommunityPage<CommunityThread>;
	following: CommunityPage<CommunityFollowing>;
	recommendations: CommunityRecommendation[];
};

const id = z.number().int().positive();

export const communityMediaSchema = z.object({ mediaId: id });
/** `cursor` is the page: react-query's infinite queries send it under this name */
export const communityMediaPageSchema = z.object({ mediaId: id, cursor: z.number().int().min(1).default(1) });
export const communityThreadSchema = z.object({ threadId: id });
export const communityCommentsSchema = z.object({ threadId: id, cursor: z.number().int().min(1).default(1) });
export const communityLikeSchema = z.object({ id, type: z.enum(["THREAD", "THREAD_COMMENT"]) });
export type CommunityLike = z.infer<typeof communityLikeSchema>;
export const communitySubscribeSchema = z.object({ threadId: id, subscribe: z.boolean() });
/** `id` edits that comment; `parentCommentId` answers one */
export const communitySaveCommentSchema = z.object({ id: id.optional(), threadId: id, parentCommentId: id.optional(), text: z.string().trim().min(1) });
export const communityDeleteCommentSchema = z.object({ id });
export const communityRateReviewSchema = z.object({ id, rating: reviewRatingSchema });
/** `id` is the recommended title, `mediaId` the one it is recommended for */
export const communityRateRecommendationSchema = z.object({ mediaId: id, id, rating: recommendationRatingSchema });

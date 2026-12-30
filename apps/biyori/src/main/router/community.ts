import { t } from "@biyori/translations/i18n";
import { TRPCError } from "@trpc/server";
import {
	communityCommentsSchema,
	communityDeleteCommentSchema,
	communityLikeSchema,
	communityMediaPageSchema,
	communityMediaSchema,
	communityRateRecommendationSchema,
	communityRateReviewSchema,
	communitySaveCommentSchema,
	communitySubscribeSchema,
	communityThreadSchema,
	type ReviewRating,
} from "../../lib/schemas/community";
import { anilistGraphql } from "../anilist/client";
import {
	liveToken,
	PAGE_SIZE,
	type RawComments,
	type RawEdges,
	type RawFollowing,
	type RawOverview,
	type RawReviews,
	type RawSocial,
	type RawThreads,
	toCastPage,
	toComment,
	toCommentPage,
	toFollowingPage,
	toOverview,
	toReviewPage,
	toSocial,
	toStaffPage,
	toThreadDetail,
	toThreadPage,
} from "../anilist/community";
import {
	COMMUNITY_CAST,
	COMMUNITY_COMMENTS,
	COMMUNITY_FOLLOWING,
	COMMUNITY_OVERVIEW,
	COMMUNITY_REVIEWS,
	COMMUNITY_SOCIAL,
	COMMUNITY_STAFF,
	COMMUNITY_THREAD,
	COMMUNITY_THREADS,
	DELETE_THREAD_COMMENT,
	RATE_REVIEW,
	SAVE_THREAD_COMMENT,
	TOGGLE_LIKE,
	TOGGLE_THREAD_SUBSCRIPTION,
} from "../anilist/queries";
import { recommendationVotes } from "../anilist/recommendation-votes";
import { readSaved, savedForADay, savedKey, saveResponse } from "../anilist/saved-responses";
import { readAnilistAuth } from "../anilist/store";
import { pendingVotes, withPendingVotes } from "../anilist/vote-queue";
import type { DatabaseClient } from "../db";
import { loadAppSettings } from "../settings";
import { t as trpc } from "../trpc";
import { mapAnilistError } from "./catalog";

/** The signed-in user; fails without a live token. */
export function viewer(): { userId: number; token: string } {
	const auth = readAnilistAuth();
	const token = liveToken(auth);
	if (!auth || !token) {
		throw new TRPCError({ code: "UNAUTHORIZED", message: t("community.signInAgain") });
	}
	return { userId: auth.userId, token };
}

/** Runs one AniList request as the signed-in user; without a live token nothing is sent. */
export async function request<T>(query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<{ data: T; userId: number }> {
	const { userId, token } = viewer();
	try {
		return { data: await anilistGraphql<T>({ query, variables, token, signal, refusable: true }), userId };
	} catch (error) {
		mapAnilistError(error);
	}
}

type Loaded<T> = { data: T; userId: number };

/** For what changes rarely: from disk for a day. Signed out it fails like `request`. */
export async function requestDaily<T>(db: DatabaseClient, query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<Loaded<T>> {
	const load = () => request<T>(query, variables, signal);
	const auth = readAnilistAuth();
	if (!auth || !liveToken(auth)) {
		return load();
	}
	return { data: await savedForADay(db, savedKey(auth.userId, query, variables), async () => (await load()).data), userId: auth.userId };
}

/** For what people keep changing: always asks AniList and keeps the answer for `savedCopy`. */
async function requestAndSave<T>(db: DatabaseClient, query: string, variables: Record<string, unknown>, signal?: AbortSignal): Promise<Loaded<T>> {
	const loaded = await request<T>(query, variables, signal);
	saveResponse(db, savedKey(loaded.userId, query, variables), loaded.data);
	return loaded;
}

/** The last answer, however old; sends nothing. */
function savedCopy<T>(db: DatabaseClient, query: string, variables: Record<string, unknown>): Loaded<T> | null {
	const auth = readAnilistAuth();
	const saved = auth && liveToken(auth) ? readSaved<T>(db, savedKey(auth.userId, query, variables)) : null;
	return auth && saved && { data: saved.data, userId: auth.userId };
}

const overviewVariables = (mediaId: number) => ({ mediaId, cast: PAGE_SIZE.cast, staff: PAGE_SIZE.staff });
const socialVariables = (mediaId: number) => ({
	mediaId,
	following: PAGE_SIZE.following,
	reviews: PAGE_SIZE.reviews,
	threads: PAGE_SIZE.threads,
	recommendations: PAGE_SIZE.recommendations,
});
const commentsVariables = (threadId: number, page: number) => ({ threadId, page, perPage: PAGE_SIZE.comments });

function mapSocial(db: DatabaseClient, mediaId: number, { data, userId }: Loaded<RawSocial>) {
	const { titleLanguage, showAdult } = loadAppSettings();
	const social = toSocial(data, userId, titleLanguage, showAdult);
	return { ...social, recommendations: withPendingVotes(social.recommendations, mediaId, pendingVotes(db, userId)) };
}

export const communityRouter = trpc.router({
	overview: trpc.procedure
		.input(communityMediaSchema)
		.query(async ({ ctx, input, signal }) => toOverview((await requestDaily<RawOverview>(ctx.db, COMMUNITY_OVERVIEW, overviewVariables(input.mediaId), signal)).data)),
	social: trpc.procedure
		.input(communityMediaSchema)
		.query(async ({ ctx, input, signal }) => mapSocial(ctx.db, input.mediaId, await requestAndSave<RawSocial>(ctx.db, COMMUNITY_SOCIAL, socialVariables(input.mediaId), signal))),
	/** Shown until `overview` and `social` answer. */
	saved: trpc.procedure.input(communityMediaSchema).query(({ ctx, input }) => {
		const overview = savedCopy<RawOverview>(ctx.db, COMMUNITY_OVERVIEW, overviewVariables(input.mediaId));
		const social = savedCopy<RawSocial>(ctx.db, COMMUNITY_SOCIAL, socialVariables(input.mediaId));
		return { overview: overview && toOverview(overview.data), social: social && mapSocial(ctx.db, input.mediaId, social) };
	}),
	/** Shown until `thread` and the first page of `comments` answer. */
	savedThread: trpc.procedure.input(communityThreadSchema).query(({ ctx, input }) => {
		const thread = savedCopy<{ Thread: unknown }>(ctx.db, COMMUNITY_THREAD, { threadId: input.threadId });
		const comments = savedCopy<{ Page: RawComments }>(ctx.db, COMMUNITY_COMMENTS, commentsVariables(input.threadId, 1));
		return { thread: thread && toThreadDetail(thread.data.Thread), comments: comments && toCommentPage(comments.data.Page, 1, comments.userId) };
	}),
	cast: trpc.procedure.input(communityMediaPageSchema).query(async ({ ctx, input, signal }) => {
		const { data } = await requestDaily<{ Media: { characters: RawEdges } | null }>(
			ctx.db,
			COMMUNITY_CAST,
			{ mediaId: input.mediaId, page: input.cursor, perPage: PAGE_SIZE.cast },
			signal,
		);
		return toCastPage(data.Media?.characters, input.cursor);
	}),
	staff: trpc.procedure.input(communityMediaPageSchema).query(async ({ ctx, input, signal }) => {
		const { data } = await requestDaily<{ Media: { staff: RawEdges } | null }>(
			ctx.db,
			COMMUNITY_STAFF,
			{ mediaId: input.mediaId, page: input.cursor, perPage: PAGE_SIZE.staff },
			signal,
		);
		return toStaffPage(data.Media?.staff, input.cursor);
	}),
	following: trpc.procedure.input(communityMediaPageSchema).query(async ({ input, signal }) => {
		const { data, userId } = await request<{ Page: RawFollowing }>(COMMUNITY_FOLLOWING, { mediaId: input.mediaId, page: input.cursor, perPage: PAGE_SIZE.following }, signal);
		return toFollowingPage(data.Page, input.cursor, userId);
	}),
	reviews: trpc.procedure.input(communityMediaPageSchema).query(async ({ input, signal }) => {
		const { data } = await request<{ Media: { reviews: RawReviews } | null }>(
			COMMUNITY_REVIEWS,
			{ mediaId: input.mediaId, page: input.cursor, perPage: PAGE_SIZE.reviews },
			signal,
		);
		return toReviewPage(data.Media?.reviews, input.cursor);
	}),
	threads: trpc.procedure.input(communityMediaPageSchema).query(async ({ input, signal }) => {
		const { data } = await request<{ Page: RawThreads }>(COMMUNITY_THREADS, { mediaId: input.mediaId, page: input.cursor, perPage: PAGE_SIZE.threads }, signal);
		return toThreadPage(data.Page, input.cursor);
	}),
	thread: trpc.procedure.input(communityThreadSchema).query(async ({ ctx, input, signal }) => {
		const { data } = await requestAndSave<{ Thread: unknown }>(ctx.db, COMMUNITY_THREAD, { threadId: input.threadId }, signal);
		return toThreadDetail(data.Thread);
	}),
	comments: trpc.procedure.input(communityCommentsSchema).query(async ({ ctx, input, signal }) => {
		const variables = commentsVariables(input.threadId, input.cursor);
		// only the first page is ever shown from disk
		const { data, userId } = await (input.cursor === 1
			? requestAndSave<{ Page: RawComments }>(ctx.db, COMMUNITY_COMMENTS, variables, signal)
			: request<{ Page: RawComments }>(COMMUNITY_COMMENTS, variables, signal));
		return toCommentPage(data.Page, input.cursor, userId);
	}),
	like: trpc.procedure.input(communityLikeSchema).mutation(async ({ input }) => {
		const { data } = await request<{ ToggleLikeV2: { isLiked: boolean | null; likeCount: number | null } }>(TOGGLE_LIKE, input);
		return { isLiked: !!data.ToggleLikeV2.isLiked, likeCount: data.ToggleLikeV2.likeCount ?? 0 };
	}),
	subscribe: trpc.procedure.input(communitySubscribeSchema).mutation(async ({ input }) => {
		const { data } = await request<{ ToggleThreadSubscription: { isSubscribed: boolean | null } }>(TOGGLE_THREAD_SUBSCRIPTION, input);
		return { isSubscribed: !!data.ToggleThreadSubscription.isSubscribed };
	}),
	saveComment: trpc.procedure.input(communitySaveCommentSchema).mutation(async ({ input }) => {
		const { text, ...ids } = input;
		const { data, userId } = await request<{ SaveThreadComment: unknown }>(SAVE_THREAD_COMMENT, { ...ids, comment: text });
		const comment = toComment(data.SaveThreadComment, userId);
		if (!comment) {
			throw new TRPCError({ code: "BAD_REQUEST", message: t("community.couldNotPost") });
		}
		return comment;
	}),
	deleteComment: trpc.procedure.input(communityDeleteCommentSchema).mutation(async ({ input }) => {
		const { data } = await request<{ DeleteThreadComment: { deleted: boolean | null } | null }>(DELETE_THREAD_COMMENT, input);
		if (!data.DeleteThreadComment?.deleted) {
			throw new TRPCError({ code: "BAD_REQUEST", message: t("community.couldNotPost") });
		}
		return { deleted: true as const };
	}),
	/** null: AniList gets the vote later */
	rateRecommendation: trpc.procedure.input(communityRateRecommendationSchema).mutation(async ({ ctx, input }) => {
		const { userId } = viewer();
		try {
			return await recommendationVotes.submit(ctx.db, userId, input);
		} catch (error) {
			mapAnilistError(error);
		}
	}),
	rateReview: trpc.procedure.input(communityRateReviewSchema).mutation(async ({ input }) => {
		const { data } = await request<{ RateReview: { rating: number | null; ratingAmount: number | null; userRating: ReviewRating | null } }>(RATE_REVIEW, {
			reviewId: input.id,
			rating: input.rating,
		});
		return { rating: data.RateReview.rating ?? 0, ratingAmount: data.RateReview.ratingAmount ?? 0, userRating: data.RateReview.userRating ?? input.rating };
	}),
});

import { t } from "@biyori/translations/i18n";
import { z } from "zod";
import { pickTitle } from "../../lib/anime-titles";
import type { TitleLanguage } from "../../lib/schemas/app-settings";
import {
	type CommunityCharacter,
	type CommunityComment,
	type CommunityFollowing,
	type CommunityOverview,
	type CommunityPage,
	type CommunityRecommendation,
	type CommunityReview,
	type CommunitySocial,
	type CommunityStaff,
	type CommunityStudio,
	type CommunityThread,
	type CommunityThreadDetail,
	type CommunityUser,
	recommendationRatingSchema,
	reviewRatingSchema,
} from "../../lib/schemas/community";
import { isAdultMedia, mapAnilistStatus, mapFormat } from "./map";

export const PAGE_SIZE = { cast: 6, staff: 6, following: 9, reviews: 4, threads: 5, recommendations: 20, comments: 25 } as const;
// AniList sets no limit on nesting; this one keeps a hostile thread from overflowing the stack
const MAX_REPLY_DEPTH = 32;

/** The token of a signed-in AniList account, or null. Checked before every request. */
export function liveToken(auth: { accessToken: string; expiresAt: number } | null, now = Date.now()): string | null {
	return auth && auth.expiresAt > now ? auth.accessToken : null;
}

const userSchema = z
	.object({ id: z.number(), name: z.string(), avatar: z.object({ medium: z.string().nullish() }).nullish() })
	.transform((user): CommunityUser => ({ id: user.id, name: user.name, avatarUrl: user.avatar?.medium ?? "" }));

const count = z
	.number()
	.nullish()
	.transform((value) => value ?? 0);
const text = z
	.string()
	.nullish()
	.transform((value) => value ?? "");

const reviewSchema: z.ZodType<CommunityReview> = z
	.object({
		id: z.number(),
		summary: text,
		body: text,
		score: count,
		rating: count,
		ratingAmount: count,
		userRating: reviewRatingSchema.catch("NO_VOTE"),
		createdAt: count,
		siteUrl: text,
		user: userSchema,
	})
	.transform(({ body, ...review }) => ({ ...review, html: body }));

const threadShape = z.object({
	id: z.number(),
	title: text,
	replyCount: count,
	viewCount: count,
	likeCount: count,
	createdAt: count,
	repliedAt: z.number().nullish(),
	replyUser: z.object({ name: z.string() }).nullish(),
	siteUrl: text,
	user: userSchema,
});

function toThread({ replyUser, repliedAt, ...thread }: z.infer<typeof threadShape>): CommunityThread {
	return { ...thread, repliedAt: repliedAt ?? null, replyUserName: replyUser?.name ?? null };
}

const threadSchema = threadShape.transform(toThread);

const threadDetailSchema = threadShape.extend({ html: text, isLiked: z.boolean().nullish(), isSubscribed: z.boolean().nullish(), isLocked: z.boolean().nullish() }).transform(
	({ html, isLiked, isSubscribed, isLocked, ...thread }): CommunityThreadDetail => ({
		...toThread(thread),
		html,
		isLiked: !!isLiked,
		isSubscribed: !!isSubscribed,
		isLocked: !!isLocked,
	}),
);

export function toThreadDetail(raw: unknown): CommunityThreadDetail {
	return threadDetailSchema.parse(raw);
}

const followingSchema = z
	.object({ id: z.number(), status: z.string().nullish(), progress: count, score: count, user: userSchema })
	.transform(({ status, ...entry }): CommunityFollowing => ({ ...entry, status: mapAnilistStatus(status), rewatching: status === "REPEATING" }));

/** Items that do not parse (a deleted user, a null node) are dropped, not the page. */
function keepValid<T>(items: unknown, schema: z.ZodType<T>): T[] {
	return (Array.isArray(items) ? items : []).flatMap((item) => {
		const parsed = schema.safeParse(item);
		return parsed.success ? [parsed.data] : [];
	});
}

type RawPage = { pageInfo?: { hasNextPage?: boolean | null } | null } | null | undefined;

function toPage<T>(raw: RawPage, items: T[], page: number): CommunityPage<T> {
	return { items, page, hasNextPage: !!raw?.pageInfo?.hasNextPage };
}

export type RawReviews = RawPage & { nodes?: unknown };
export type RawThreads = RawPage & { threads?: unknown };
export type RawFollowing = RawPage & { mediaList?: unknown };
export type RawComments = RawPage & { threadComments?: unknown };

export const toReviewPage = (raw: RawReviews | null | undefined, page: number) => toPage(raw, keepValid(raw?.nodes, reviewSchema), page);
export const toThreadPage = (raw: RawThreads | null | undefined, page: number) => toPage(raw, keepValid(raw?.threads, threadSchema), page);
/** AniList counts you among the people you follow; your own entry is on the page already. */
export const toFollowingPage = (raw: RawFollowing | null | undefined, page: number, viewerId: number) =>
	toPage(
		raw,
		keepValid(raw?.mediaList, followingSchema).filter((entry) => entry.user.id !== viewerId),
		page,
	);

const commentSchema = z.object({
	id: z.number(),
	html: text,
	text: text,
	likeCount: count,
	isLiked: z.boolean().nullish(),
	isLocked: z.boolean().nullish(),
	createdAt: count,
	siteUrl: text,
	// null for a deleted account; its replies are still worth showing
	user: userSchema.nullish().transform((user) => user ?? { id: 0, name: t("community.deletedUser"), avatarUrl: "" }),
	childComments: z.unknown(),
});

/** One comment with its replies; null when it does not parse, so a bad one only loses itself. */
export function toComment(raw: unknown, viewerId: number, depth = 0): CommunityComment | null {
	const parsed = commentSchema.safeParse(raw);
	if (!parsed.success) {
		return null;
	}
	const { childComments, isLiked, isLocked, ...comment } = parsed.data;
	return {
		...comment,
		isLiked: !!isLiked,
		isLocked: !!isLocked,
		mine: comment.user.id === viewerId,
		replies: depth < MAX_REPLY_DEPTH ? toComments(childComments, viewerId, depth + 1) : [],
	};
}

function toComments(raw: unknown, viewerId: number, depth: number): CommunityComment[] {
	return (Array.isArray(raw) ? raw : []).flatMap((item) => toComment(item, viewerId, depth) ?? []);
}

export function toCommentPage(raw: RawComments | null | undefined, page: number, viewerId: number): CommunityPage<CommunityComment> {
	return toPage(raw, toComments(raw?.threadComments, viewerId, 0), page);
}

const recommendationSchema = z.object({
	rating: z.number(),
	userRating: recommendationRatingSchema.catch("NO_RATING"),
	mediaRecommendation: z.object({
		id: z.number(),
		type: z.enum(["ANIME", "MANGA"]),
		format: z.string().nullish(),
		isAdult: z.boolean().nullish(),
		genres: z.array(z.string()).nullish(),
		title: z.object({ romaji: z.string().nullish(), english: z.string().nullish(), native: z.string().nullish() }),
		coverImage: z.object({ extraLarge: z.string().nullish(), large: z.string().nullish() }).nullish(),
	}),
});

function toRecommendations(nodes: unknown, titleLanguage: TitleLanguage, showAdult: boolean): CommunityRecommendation[] {
	return keepValid(nodes, recommendationSchema).flatMap(({ rating, userRating, mediaRecommendation: media }) => {
		// one the viewer voted on stays, or their dislike could hide it and never be taken back
		const disliked = rating <= 0 && userRating === "NO_RATING";
		if (disliked || (!showAdult && isAdultMedia(media.isAdult, media.genres))) {
			return [];
		}
		return {
			id: media.id,
			mediaType: media.type,
			title: pickTitle(media.title, titleLanguage),
			coverUrl: media.coverImage?.extraLarge || media.coverImage?.large || "",
			format: mapFormat(media.format),
			votes: rating,
			userRating,
		};
	});
}

const personSchema = z
	.object({
		id: z.number(),
		name: z.object({ full: text, native: text }),
		image: z.object({ medium: z.string().nullish() }).nullish(),
	})
	.transform(({ id, name, image }) => ({ id, name: name.full.trim() || name.native.trim(), imageUrl: image?.medium ?? "" }))
	.refine((person) => person.name !== "");

const voiceRoleSchema = z
	.object({ roleNotes: text, voiceActor: z.intersection(personSchema, z.object({ languageV2: text })) })
	.transform(({ roleNotes, voiceActor: { languageV2, ...person } }) => ({ ...person, language: languageV2, note: roleNotes.trim() }));

const characterSchema = z.object({ role: z.enum(["MAIN", "SUPPORTING", "BACKGROUND"]).nullable().catch(null), node: personSchema, voiceActorRoles: z.unknown() }).transform(
	({ role, node, voiceActorRoles }): CommunityCharacter => ({
		...node,
		role,
		// one entry per actor: AniList repeats them for each role note
		voiceActors: [...new Map(keepValid(voiceActorRoles, voiceRoleSchema).map((actor) => [actor.id, actor])).values()],
	}),
);

const staffSchema = z.object({ id: z.number(), role: text, node: personSchema }).transform(({ id, role, node }): CommunityStaff => ({ id, role: role.trim(), person: node }));

const studioSchema = z.object({ isMain: z.boolean().nullish(), node: z.object({ id: z.number(), name: z.string() }) });

/** The same studio can be listed twice, as main and as producer. */
function toStudios(edges: unknown): CommunityStudio[] {
	const studios = new Map<string, CommunityStudio>();
	for (const { isMain, node } of keepValid(edges, studioSchema)) {
		const name = node.name.trim();
		const known = studios.get(name.toLowerCase());
		if (name) {
			studios.set(name.toLowerCase(), { id: known?.id ?? node.id, name, isMain: !!isMain || !!known?.isMain });
		}
	}
	return [...studios.values()];
}

export type RawEdges = RawPage & { edges?: unknown };

export const toCastPage = (raw: RawEdges | null | undefined, page: number) => toPage(raw, keepValid(raw?.edges, characterSchema), page);
export const toStaffPage = (raw: RawEdges | null | undefined, page: number) => toPage(raw, keepValid(raw?.edges, staffSchema), page);

const STATUSES = ["Currently watching", "Completed", "On hold", "Dropped", "Plan to watch"] as const;

export type RawOverview = {
	Media?: {
		stats?: {
			scoreDistribution?: ({ score?: number | null; amount?: number | null } | null)[] | null;
			statusDistribution?: ({ status?: string | null; amount?: number | null } | null)[] | null;
		} | null;
		characters?: RawEdges | null;
		staff?: RawEdges | null;
		studios?: { edges?: unknown } | null;
	} | null;
};

export type RawSocial = {
	Media?: { reviews?: RawReviews | null; recommendations?: { nodes?: unknown } | null } | null;
	threads?: RawThreads | null;
	following?: RawFollowing | null;
};

export const toSocial = (raw: RawSocial, viewerId: number, titleLanguage: TitleLanguage, showAdult: boolean): CommunitySocial => ({
	reviews: toReviewPage(raw.Media?.reviews, 1),
	threads: toThreadPage(raw.threads, 1),
	following: toFollowingPage(raw.following, 1, viewerId),
	recommendations: toRecommendations(raw.Media?.recommendations?.nodes, titleLanguage, showAdult),
});

export function toOverview(raw: RawOverview): CommunityOverview {
	const stats = raw.Media?.stats;
	const scores = Array.from({ length: 10 }, (_, index) => ({ score: (index + 1) * 10, count: 0 }));
	for (const entry of stats?.scoreDistribution ?? []) {
		const bucket = scores.find((item) => item.score === entry?.score);
		if (bucket) {
			bucket.count = entry?.amount ?? 0;
		}
	}
	const statuses = STATUSES.map((status) => ({ status: status as string, count: 0 }));
	for (const entry of stats?.statusDistribution ?? []) {
		// REPEATING folds into "Currently watching", so amounts add up
		const bucket = entry?.status ? statuses.find((item) => item.status === mapAnilistStatus(entry.status)) : undefined;
		if (bucket) {
			bucket.count += entry?.amount ?? 0;
		}
	}
	return {
		cast: toCastPage(raw.Media?.characters, 1),
		staff: toStaffPage(raw.Media?.staff, 1),
		studios: toStudios(raw.Media?.studios?.edges),
		scores,
		statuses,
	};
}

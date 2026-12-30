import { log } from "@biyori/logger";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { withVote } from "../../lib/recommendation-votes";
import { type CommunityRecommendation, communityRateRecommendationSchema, type RecommendationRating } from "../../lib/schemas/community";
import type { DatabaseClient } from "../db";
import { appSetting } from "../db/schema";
import { rejectsToken } from "./rejects-token";

type Vote = z.infer<typeof communityRateRecommendationSchema>;
export type VoteResult = { votes: number; userRating: RecommendationRating };
type Waiter = { resolve: (result: VoteResult | null) => void; reject: (error: unknown) => void };

/** AniList's own limit on votes is "1 minute timeout"; a little more, so the retry does not land in the same minute. */
const RETRY_MS = 65_000;

const votesSchema = z.array(communityRateRecommendationSchema);
const same = (a: Vote, b: Vote) => a.mediaId === b.mediaId && a.id === b.id;
const keyOf = (vote: Vote) => `${vote.mediaId}:${vote.id}`;
// per account: a vote never goes out as someone else
const settingKey = (userId: number) => `anilist.recommendationVotes:${userId}`;

/** The votes AniList does not have yet, oldest first. */
export function pendingVotes(db: DatabaseClient, userId: number): Vote[] {
	const value = db
		.select({ value: appSetting.value })
		.from(appSetting)
		.where(eq(appSetting.key, settingKey(userId)))
		.get()?.value;
	if (!value) {
		return [];
	}
	try {
		return votesSchema.parse(JSON.parse(value));
	} catch {
		return [];
	}
}

function storeVotes(db: DatabaseClient, userId: number, votes: Vote[]): void {
	const key = settingKey(userId);
	if (votes.length === 0) {
		db.delete(appSetting).where(eq(appSetting.key, key)).run();
		return;
	}
	const value = JSON.stringify(votes);
	db.insert(appSetting).values({ key, value }).onConflictDoUpdate({ target: appSetting.key, set: { value } }).run();
}

/** What AniList answered, with the votes it does not have yet. */
export function withPendingVotes(items: CommunityRecommendation[], mediaId: number, votes: Vote[]): CommunityRecommendation[] {
	return items.map((item) => {
		const vote = votes.find((entry) => entry.mediaId === mediaId && entry.id === item.id);
		return vote ? withVote(item, vote.rating) : item;
	});
}

/** Too fast, offline, AniList down or a login to renew: the same vote can work later. Its vote limit is an ordinary error with this text, not a 429. */
function worthRetrying(error: unknown): boolean {
	const { status, message } = error as { status?: number; message: string };
	return !status || status < 400 || status === 429 || status >= 500 || rejectsToken(message, status, true) || /too many|slow down/i.test(message);
}

/** Sends votes one at a time. One AniList refuses for now stays in the database and goes out later, also after a restart. */
export function createVoteQueue(options: {
	/** null while signed out */
	userId: () => number | null;
	/** null: AniList took the vote but did not say how it stands now */
	send: (vote: Vote) => Promise<VoteResult | null>;
	retryMs?: number;
}) {
	const waiters = new Map<string, Waiter>();
	let running = false;
	let retry: ReturnType<typeof setTimeout> | null = null;

	const settle = (vote: Vote, done: (waiter: Waiter) => void) => {
		const waiter = waiters.get(keyOf(vote));
		waiters.delete(keyOf(vote));
		if (waiter) {
			done(waiter);
		}
	};

	async function flush(db: DatabaseClient): Promise<void> {
		if (running || retry) {
			return;
		}
		running = true;
		try {
			for (;;) {
				const userId = options.userId();
				const vote = userId === null ? undefined : pendingVotes(db, userId)[0];
				if (userId === null || !vote) {
					return;
				}
				// the viewer may have changed the vote while it was being sent; the newer one then stays queued
				const remove = () => {
					const votes = pendingVotes(db, userId);
					const current = votes.some((entry) => same(entry, vote) && entry.rating === vote.rating);
					storeVotes(
						db,
						userId,
						votes.filter((entry) => !(same(entry, vote) && entry.rating === vote.rating)),
					);
					return current;
				};
				try {
					const result = await options.send(vote);
					if (remove()) {
						settle(vote, (waiter) => waiter.resolve(result));
					}
				} catch (error) {
					if (worthRetrying(error)) {
						retry = setTimeout(() => {
							retry = null;
							void flush(db);
						}, options.retryMs ?? RETRY_MS);
						return;
					}
					log.warn("AniList refused a recommendation vote", error);
					if (remove()) {
						settle(vote, (waiter) => waiter.reject(error));
					}
				}
			}
		} finally {
			running = false;
			// whoever still waits is told "later" (null): the vote is stored
			for (const waiter of waiters.values()) {
				waiter.resolve(null);
			}
			waiters.clear();
		}
	}

	return {
		flush,
		/** AniList's answer, or null when the vote goes out later or a newer one took its place. */
		submit(db: DatabaseClient, userId: number, vote: Vote): Promise<VoteResult | null> {
			settle(vote, (waiter) => waiter.resolve(null));
			storeVotes(db, userId, [...pendingVotes(db, userId).filter((entry) => !same(entry, vote)), vote]);
			if (retry) {
				return Promise.resolve(null);
			}
			return new Promise((resolve, reject) => {
				waiters.set(keyOf(vote), { resolve, reject });
				void flush(db);
			});
		},
	};
}

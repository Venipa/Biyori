import { expect, test } from "bun:test";
import type { RecommendationRating } from "../../lib/schemas/community";
import { migratedTestDb } from "../db/test-db";
import { createVoteQueue, pendingVotes, withPendingVotes } from "./vote-queue";

const vote = (id: number, rating: RecommendationRating) => ({ mediaId: 1, id, rating });
const anilistError = (message: string, status: number) => Object.assign(new Error(message), { status });
const tooMany = () => anilistError("Too many recommendations created recently. Slow down. (1 minute timeout)", 400);
const settled = () => new Promise((resolve) => setTimeout(resolve, 40));

function setup(send: (vote: { mediaId: number; id: number; rating: RecommendationRating }) => Promise<{ votes: number; userRating: RecommendationRating }>, retryMs = 10) {
	const { db } = migratedTestDb();
	return { db, queue: createVoteQueue({ userId: () => 7, send, retryMs }) };
}

test("a vote AniList has no room for is kept and sent later, without an error", async () => {
	const sent: string[] = [];
	let limited = true;
	const { db, queue } = setup(async ({ id, rating }) => {
		if (limited) {
			throw tooMany();
		}
		sent.push(`${id} ${rating}`);
		return { votes: 5, userRating: rating };
	});
	expect(await queue.submit(db, 7, vote(2, "RATE_UP"))).toBeNull();
	expect(await queue.submit(db, 7, vote(3, "RATE_UP"))).toBeNull();
	// changed before it went out: only the last choice counts
	expect(await queue.submit(db, 7, vote(2, "RATE_DOWN"))).toBeNull();
	expect(pendingVotes(db, 7)).toEqual([vote(3, "RATE_UP"), vote(2, "RATE_DOWN")]);
	limited = false;
	await settled();
	expect(sent).toEqual(["3 RATE_UP", "2 RATE_DOWN"]);
	expect(pendingVotes(db, 7)).toEqual([]);
});

test("a vote changed while the old one is on its way is sent after it", async () => {
	const sent: RecommendationRating[] = [];
	const { db, queue } = setup(async ({ rating }) => {
		sent.push(rating);
		await new Promise((resolve) => setTimeout(resolve, 5));
		return { votes: 5, userRating: rating };
	});
	const first = queue.submit(db, 7, vote(2, "RATE_UP"));
	const second = queue.submit(db, 7, vote(2, "NO_RATING"));
	expect(await first).toBeNull();
	expect(await second).toEqual({ votes: 5, userRating: "NO_RATING" });
	expect(sent).toEqual(["RATE_UP", "NO_RATING"]);
	expect(pendingVotes(db, 7)).toEqual([]);
});

test("a real refusal is reported and not tried again; other accounts' votes stay out of it", async () => {
	const { db, queue } = setup(async () => {
		throw anilistError("Validation", 400);
	});
	const other = createVoteQueue({
		userId: () => 8,
		send: async () => {
			throw tooMany();
		},
		retryMs: 60_000,
	});
	await other.submit(db, 8, vote(9, "RATE_UP"));
	await expect(queue.submit(db, 7, vote(2, "RATE_UP"))).rejects.toThrow("Validation");
	expect(pendingVotes(db, 7)).toEqual([]);
	expect(pendingVotes(db, 8)).toEqual([vote(9, "RATE_UP")]);
});

test("a vote waits out a lost connection, a broken answer and a rejected login", async () => {
	for (const error of [
		new TypeError("fetch failed"),
		anilistError("Invalid AniList response", 200),
		anilistError("", 503),
		anilistError("Invalid token", 400),
		anilistError("", 401),
	]) {
		const { db, queue } = setup(async () => {
			throw error;
		}, 60_000);
		expect(await queue.submit(db, 7, vote(2, "RATE_UP"))).toBeNull();
		expect(pendingVotes(db, 7)).toEqual([vote(2, "RATE_UP")]);
	}
});

test("an unsent vote replaces the one AniList still counts", () => {
	const item = { id: 2, mediaType: "ANIME" as const, title: "", coverUrl: "", format: "TV", votes: 10, userRating: "RATE_UP" as const };
	expect(withPendingVotes([item, { ...item, id: 3 }], 1, [vote(2, "RATE_DOWN")]).map((entry) => [entry.votes, entry.userRating])).toEqual([
		[8, "RATE_DOWN"],
		[10, "RATE_UP"],
	]);
	expect(withPendingVotes([item], 5, [vote(2, "RATE_DOWN")])).toEqual([item]);
});

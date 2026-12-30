import { expect, test } from "bun:test";
import { liveToken, toCommentPage, toOverview, toSocial } from "./community";

const user = (id: number) => ({ id, name: `u${id}`, avatar: null });
const comment = (id: number, userId: number, childComments: unknown = null) => ({ id, user: user(userId), html: "<p>x</p>", text: "x", likeCount: 0, createdAt: 1, childComments });

test("no request without a live token", () => {
	expect(liveToken(null)).toBeNull();
	expect(liveToken({ accessToken: "a", expiresAt: 100 }, 100)).toBeNull();
	expect(liveToken({ accessToken: "a", expiresAt: 101 }, 100)).toBe("a");
});

test("a broken reply only loses itself; nesting and `mine` survive", () => {
	const page = toCommentPage({ pageInfo: { hasNextPage: true }, threadComments: [comment(1, 7, [{ id: "bad" }, null, comment(2, 9, [comment(3, 7)])])] }, 2, 7);
	const [top] = page.items;
	expect(page).toMatchObject({ page: 2, hasNextPage: true });
	expect(top.mine).toBe(true);
	expect(top.replies.map((reply) => [reply.id, reply.mine])).toEqual([[2, false]]);
	expect(top.replies[0].replies[0]).toMatchObject({ id: 3, mine: true, replies: [] });
});

test("a deleted author keeps the comment and its replies", () => {
	const [top] = toCommentPage({ threadComments: [{ ...comment(1, 7, [comment(2, 7)]), user: null }] }, 1, 7).items;
	expect(top.mine).toBe(false);
	expect(top.replies.map((reply) => reply.id)).toEqual([2]);
});

test("hostile nesting is cut off instead of overflowing", () => {
	let deep: unknown = null;
	for (let id = 1; id <= 20_000; id++) {
		deep = [comment(id, 1, deep)];
	}
	let [node] = toCommentPage({ threadComments: deep }, 1, 1).items;
	let depth = 0;
	while (node.replies[0]) {
		node = node.replies[0];
		depth++;
	}
	expect(depth).toBeLessThan(100);
});

test("overview fills missing buckets, and folds rewatching", () => {
	const raw = {
		Media: {
			stats: {
				scoreDistribution: [{ score: 80, amount: 5 }],
				statusDistribution: [
					{ status: "CURRENT", amount: 2 },
					{ status: "REPEATING", amount: 3 },
				],
			},
		},
	};
	const overview = toOverview(raw);
	expect(overview.scores).toHaveLength(10);
	expect(overview.scores.filter((bucket) => bucket.count)).toEqual([{ score: 80, count: 5 }]);
	expect(overview.statuses[0]).toEqual({ status: "Currently watching", count: 5 });
});

test("following folds rewatching and leaves out the viewer", () => {
	const { following } = toSocial({ following: { mediaList: [1, 9].map((id) => ({ id, status: "REPEATING", progress: 3, score: 0, user: user(id) })) } }, 9, "Romaji", false);
	expect(following.items.map((item) => item.user.id)).toEqual([1]);
	expect(following.items[0]).toMatchObject({ status: "Currently watching", rewatching: true });
});

test("cast, staff and studios drop broken items, not the list", () => {
	const person = (id: number, name = `p${id} `) => ({ id, name: { full: name, native: null }, image: null });
	const raw = {
		Media: {
			characters: {
				pageInfo: { hasNextPage: true },
				edges: [
					null,
					{ role: "MAIN", node: null },
					{ role: "MAIN", node: person(1), voiceActorRoles: [{ voiceActor: null }, { voiceActor: { ...person(2), languageV2: "Japanese" } }] },
					{ role: "SUPPORTING", node: person(3), voiceActorRoles: null },
				],
			},
			staff: {
				edges: [
					{ id: 10, role: "Director", node: person(4) },
					{ id: 11, role: "Storyboard", node: person(4) },
					{ id: 12, node: null },
				],
			},
			studios: {
				edges: [
					{ isMain: false, node: { id: 5, name: "Trigger " } },
					{ isMain: true, node: { id: 5, name: "Trigger" } },
					{ isMain: false, node: null },
					{ isMain: false, node: { id: 6, name: "Kadokawa" } },
				],
			},
		},
	};
	const overview = toOverview(raw);
	expect(overview.cast.hasNextPage).toBe(true);
	expect(overview.cast.items.map((item) => [item.name, item.voiceActors.map((actor) => actor.name)])).toEqual([
		["p1", ["p2"]],
		["p3", []],
	]);
	expect(overview.staff.items.map((item) => [item.id, item.person.id])).toEqual([
		[10, 4],
		[11, 4],
	]);
	expect(overview.studios).toEqual([
		{ id: 5, name: "Trigger", isMain: true },
		{ id: 6, name: "Kadokawa", isMain: false },
	]);
});

test("recommendations drop broken, adult and disliked ones, but keep what the viewer voted on", () => {
	const media = (id: number, isAdult = false) => ({ id, type: "MANGA", isAdult, genres: [], title: { romaji: `m${id}` }, coverImage: null });
	const raw = {
		Media: {
			recommendations: {
				nodes: [
					{ rating: 4, userRating: "RATE_UP", mediaRecommendation: media(1) },
					{ rating: 4, mediaRecommendation: null },
					{ rating: 0, userRating: "NO_RATING", mediaRecommendation: media(2) },
					{ rating: -3, userRating: "RATE_DOWN", mediaRecommendation: media(3) },
					{ rating: 9, userRating: null, mediaRecommendation: media(4, true) },
				],
			},
		},
	};
	const shown = (showAdult: boolean) => toSocial(raw, 9, "Romaji", showAdult).recommendations.map((item) => [item.id, item.userRating]);
	expect(shown(false)).toEqual([
		[1, "RATE_UP"],
		[3, "RATE_DOWN"],
	]);
	expect(shown(true)).toEqual([
		[1, "RATE_UP"],
		[3, "RATE_DOWN"],
		[4, "NO_RATING"],
	]);
});

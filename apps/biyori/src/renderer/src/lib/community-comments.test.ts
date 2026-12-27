import { describe, expect, test } from "bun:test";
import type { CommunityComment } from "../../../lib/schemas/community";
import { insertComment, removeComment, replaceComment } from "./community-comments";

const comment = (id: number, replies: CommunityComment[] = []): CommunityComment => ({
	id,
	html: `<p>${id}</p>`,
	text: String(id),
	likeCount: 0,
	isLiked: false,
	isLocked: false,
	mine: false,
	createdAt: id,
	siteUrl: "",
	user: { id: 1, name: "a", avatarUrl: "" },
	replies,
});

const tree = () => [comment(1, [comment(2, [comment(3)])]), comment(4)];
const shape = (list: CommunityComment[]): unknown[] => list.map((c) => (c.replies.length ? [c.id, shape(c.replies)] : c.id));

describe("comment tree", () => {
	test("inserts under a nested parent or at the end", () => {
		expect(shape(insertComment(tree(), comment(5), 3))).toEqual([[1, [[2, [[3, [5]]]]]], 4]);
		expect(shape(insertComment(tree(), comment(5)))).toEqual([[1, [[2, [3]]]], 4, 5]);
	});

	test("replaces a nested comment and keeps its replies", () => {
		const next = replaceComment(tree(), 2, { ...comment(2), text: "edited" });
		expect(next[0]?.replies[0]?.text).toBe("edited");
		expect(shape(next)).toEqual(shape(tree()));
	});

	test("removes a nested comment with its replies", () => {
		expect(shape(removeComment(tree(), 2))).toEqual([1, 4]);
	});

	test("leaves the list untouched when the comment is not loaded", () => {
		const list = tree();
		expect(insertComment(list, comment(5), 99)).toBe(list);
		expect(replaceComment(list, 99, { likeCount: 3 })).toBe(list);
		expect(removeComment(list, 99)).toBe(list);
	});
});

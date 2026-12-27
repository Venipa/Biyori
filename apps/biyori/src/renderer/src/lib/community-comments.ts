import type { CommunityComment } from "@/lib/schemas/community";

/** Applies `change` to the comment with that id wherever it is nested; `null` removes it. Untouched branches keep their identity. */
function mapComment(list: CommunityComment[], id: number, change: (comment: CommunityComment) => CommunityComment | null): CommunityComment[] {
	let changed = false;
	const next = list.flatMap((comment) => {
		if (comment.id === id) {
			changed = true;
			return change(comment) ?? [];
		}
		const replies = mapComment(comment.replies, id, change);
		if (replies === comment.replies) {
			return comment;
		}
		changed = true;
		return { ...comment, replies };
	});
	return changed ? next : list;
}

/** Under `parentId`, or at the end without one. A parent that is not loaded leaves the list as it is. */
export function insertComment(list: CommunityComment[], comment: CommunityComment, parentId?: number): CommunityComment[] {
	return parentId === undefined ? [...list, comment] : mapComment(list, parentId, (parent) => ({ ...parent, replies: [...parent.replies, comment] }));
}

/** Takes the new fields (a full comment or a like result) and keeps the loaded replies. */
export function replaceComment(list: CommunityComment[], id: number, fields: Partial<CommunityComment>): CommunityComment[] {
	return mapComment(list, id, (old) => ({ ...old, ...fields, replies: old.replies }));
}

export function removeComment(list: CommunityComment[], id: number): CommunityComment[] {
	return mapComment(list, id, () => null);
}

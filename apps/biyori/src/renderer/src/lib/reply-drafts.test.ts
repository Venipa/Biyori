import { expect, test } from "bun:test";
import { draftKey, setDraft, unsentKeys } from "./reply-drafts";

test("a draft being sent does not hide another unsent one", () => {
	const reply = draftKey({ threadId: 1 });
	const nested = draftKey({ threadId: 1, parentCommentId: 5 });
	const other = draftKey({ threadId: 11 });
	for (const key of [reply, nested, other]) {
		setDraft(key, "x");
	}
	expect(unsentKeys([], 1)).toEqual([reply, nested]);
	expect(unsentKeys([reply], 1)).toEqual([nested]);
	expect(unsentKeys([reply, nested], 1)).toEqual([]);
	expect(unsentKeys([reply])).toEqual([nested, other]);
	for (const key of [reply, nested, other]) {
		setDraft(key);
	}
	expect(unsentKeys([])).toEqual([]);
});

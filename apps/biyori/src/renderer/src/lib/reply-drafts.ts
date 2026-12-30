export type DraftTarget = { threadId: number; parentCommentId?: number; id?: number };

// outlives the panel: a reply that fails after the panel closed is still there when it opens again
const drafts = new Map<string, string>();
const listeners = new Set<() => void>();

function emit(): void {
	for (const listener of listeners) {
		listener();
	}
}

export function subscribeDrafts(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export const draftKey = (target: DraftTarget) => `${target.threadId}:${target.parentCommentId ?? ""}:${target.id ?? ""}`;

export const getDraft = (key: string) => drafts.get(key);

export function setDraft(key: string, text?: string): void {
	if (text === undefined) {
		drafts.delete(key);
	} else {
		drafts.set(key, text);
	}
	emit();
}

/** Drafts in one thread, or anywhere, without the ones being sent right now. */
export const unsentKeys = (sending: string[], threadId?: number) =>
	[...drafts.keys()].filter((key) => !sending.includes(key) && (threadId === undefined || key.startsWith(`${threadId}:`)));

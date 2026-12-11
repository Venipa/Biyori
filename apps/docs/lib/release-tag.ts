import { isGreaterThan } from "verkit";

const bare = (tag: string) => tag.replace(/^v/, "");

/** True while `since` is newer than the latest published release; no known release shows the tag as is. */
export function isUnreleased(since: string, latest: string | null | undefined): boolean {
	return !!latest && isGreaterThan(bare(since), bare(latest));
}

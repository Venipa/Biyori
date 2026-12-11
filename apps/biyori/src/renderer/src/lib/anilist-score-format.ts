import { type AnilistScoreFormat, parseScoreFormat } from "@/lib/anilist-score";
import { trpc } from "@/mainview/trpc";

/** Score scale of the active list account (AniList's own setting, fixed for other services). */
export function useAnilistScoreFormat(): AnilistScoreFormat {
	const status = trpc.account.status.useQuery();
	return parseScoreFormat(status.data?.scoreFormat);
}

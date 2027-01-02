import type { IdPair } from "../track/carry-over";
import { anilistGraphql } from "./client";

const PER_PAGE = 50;
const QUERY = `query ($ids: [Int], $malIds: [Int]) {
	Page(perPage: ${PER_PAGE}) {
		media(type: ANIME, id_in: $ids, idMal_in: $malIds) { id idMal }
	}
}`;

/** The MyAnimeList numbers of AniList titles, or the other way round. Works signed out. A title without a counterpart is left out. */
export async function loadIdPairs(by: "anilist" | "myanimelist", ids: readonly number[]): Promise<IdPair[]> {
	const pairs: IdPair[] = [];
	for (let index = 0; index < ids.length; index += PER_PAGE) {
		const part = ids.slice(index, index + PER_PAGE);
		const data = await anilistGraphql<{ Page: { media: { id: number; idMal: number | null }[] } }>({
			query: QUERY,
			variables: by === "anilist" ? { ids: part } : { malIds: part },
		});
		pairs.push(...data.Page.media.flatMap((media) => (media.idMal == null ? [] : [{ anilistId: media.id, malId: media.idMal }])));
	}
	return pairs;
}

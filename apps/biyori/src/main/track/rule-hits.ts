import { insideAnyFolder } from "../../lib/folder-path";
import { applyFolderRules } from "../../lib/folder-rules";
import type { FolderRule } from "../../lib/schemas/folder-rule";
import { hana, type ScanHit } from "./hana-client";

type Rule = Pick<FolderRule, "path" | "season" | "from" | "to" | "animeId" | "offset">;

/**
 * Re-routes hits under rule folders; the raw parse is used so relation redirects from the scan don't shift the rule's range.
 * Files the scanner matched to nothing (`animeId` 0) stay only when a rule covers them.
 */
export async function applyFolderRulesToHits(rules: readonly Rule[], hits: ScanHit[]): Promise<ScanHit[]> {
	const hasRule = insideAnyFolder(rules.map((rule) => rule.path));
	const routed = await Promise.all(
		hits.map(async (hit) => {
			if (!hasRule(hit.path)) {
				return hit;
			}
			const parsed = await hana.parse({ input: hit.path, path: true }).catch(() => null);
			// a range file has one hit per episode: route that hit's own number, not the range's last
			const inRange = parsed?.episodeLow != null && parsed.episodeHigh != null && parsed.episodeLow < parsed.episodeHigh;
			// no redirect touched an unmatched file, and the scan read its number together with its neighbours
			const ownNumber = inRange || hit.animeId === 0;
			const target = applyFolderRules(rules, { path: hit.path, season: parsed?.season ?? null, episode: ownNumber ? hit.episode : (parsed?.episode ?? hit.episode) });
			return target ? { ...hit, ...target } : hit;
		}),
	);
	return routed.filter((hit) => hit.animeId > 0);
}

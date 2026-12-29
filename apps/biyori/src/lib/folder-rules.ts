import { isPathInsideFolder } from "./folder-path";
import type { FolderRule } from "./schemas/folder-rule";

/** `episodes` is the length of the rule's anime, when known. */
export type RuleFields = Pick<FolderRule, "path" | "season" | "from" | "to" | "animeId" | "offset"> & { episodes?: number };

/** First rule covering the file wins. A file without a parsed season counts as season 1. */
export function applyFolderRules(rules: readonly RuleFields[], file: { path: string; season: number | null; episode: number }): { animeId: number; episode: number } | null {
	for (const rule of rules) {
		if (!isPathInsideFolder(file.path, rule.path)) {
			continue;
		}
		if (rule.season != null && (file.season ?? 1) !== rule.season) {
			continue;
		}
		if (file.episode < rule.from || (rule.to != null && file.episode > rule.to)) {
			continue;
		}
		// a movie or single OVA has no other episode, whatever number the file carries ("S00E04")
		if (rule.episodes === 1) {
			return { animeId: rule.animeId, episode: 1 };
		}
		const episode = file.episode + rule.offset;
		if (episode < 0) {
			continue;
		}
		return { animeId: rule.animeId, episode };
	}
	return null;
}

import { z } from "zod";

const folderRuleBase = z.object({
	path: z.string().min(1),
	/** null = any season; 0 = specials (S00) */
	season: z.number().int().min(0).nullable(),
	from: z.number().int().min(0),
	to: z.number().int().min(0).nullable(),
	animeId: z.number().int().positive(),
	offset: z.number().int(),
});

/** Routes episodes of one series folder to another anime, e.g. a split cour or S00 specials. */
export const folderRuleSchema = folderRuleBase.extend({
	id: z.string().min(1),
	title: z.string(),
	/** whose number `animeId` is; the rule only counts on that service. Missing in rules saved by older versions until the next start */
	service: z.enum(["anilist", "myanimelist", "kitsu"]).optional(),
	/** copied from a rule of another service */
	carried: z.boolean().optional(),
});

const validRange = (rule: { from: number; to: number | null }) => rule.to == null || rule.to >= rule.from;
const invalidRange = { message: "library.rule.invalidRange", path: ["to"] };

export const folderRuleInputSchema = folderRuleBase.refine(validRange, invalidRange);
export const folderRuleUpdateSchema = folderRuleBase
	.omit({ path: true })
	.extend({ id: z.string().min(1) })
	.refine(validRange, invalidRange);

export type FolderRuleInput = z.infer<typeof folderRuleInputSchema>;
export type FolderRuleUpdate = z.infer<typeof folderRuleUpdateSchema>;
export type FolderRule = z.infer<typeof folderRuleSchema>;

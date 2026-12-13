import { z } from "zod";
import { listStatusSchema } from "../../shared/list";

function scoreValue(value: unknown): unknown {
	if (value === undefined) {
		return undefined;
	}
	if (value === "" || value === null) {
		return null;
	}
	const n = typeof value === "number" ? value : Number(value);
	if (!Number.isFinite(n) || n <= 0) {
		return null;
	}
	return Math.trunc(n);
}

const LIST_DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

export const animeListEntrySchema = z.object({
	status: listStatusSchema,
	progress: z.coerce.number().int().min(0, "common.required"),
	notes: z.preprocess((value) => (typeof value === "string" ? value : ""), z.string()),
	rewatching: z.boolean(),
	score: z.preprocess(scoreValue, z.number().int().min(1).max(100).nullable().optional()),
	timesRewatched: z.number().int().min(0).optional(),
	// a full or partial ISO date ("2024", "2024-05", "2024-05-03")
	dateStarted: z.string().regex(LIST_DATE).nullable().optional(),
	dateCompleted: z.string().regex(LIST_DATE).nullable().optional(),
});

export const animeInfoFormSchema = animeListEntrySchema.extend({
	timesRewatched: z.coerce.number().int().min(0),
	dateStarted: z.string().transform((value) => (value.length === 0 ? null : value)),
	dateCompleted: z.string().transform((value) => (value.length === 0 ? null : value)),
	folder: z.string(),
	fansub: z.string(),
	userSynonyms: z.string(),
});

export type AnimeListEntryInput = z.input<typeof animeListEntrySchema>;
export type AnimeListEntry = z.output<typeof animeListEntrySchema>;
export type AnimeInfoFormInput = z.input<typeof animeInfoFormSchema>;
export type AnimeInfoFormValues = z.output<typeof animeInfoFormSchema>;

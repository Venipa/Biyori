import { z } from "zod";

/** Kitsu password grant; the password is sent to Kitsu once and never stored. */
export const kitsuLoginSchema = z.object({
	username: z.string().trim().min(1, "common.required"),
	password: z.string().min(1, "common.required"),
});

export type KitsuLogin = z.infer<typeof kitsuLoginSchema>;

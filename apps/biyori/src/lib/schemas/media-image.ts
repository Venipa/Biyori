import { z } from "zod";

/** cover and banner belong to a title, avatar and profile-banner to the account (the id is the user id) */
export const mediaImageKindSchema = z.enum(["cover", "banner", "avatar", "profile-banner"]);

export type MediaImageKind = z.infer<typeof mediaImageKindSchema>;

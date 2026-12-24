import { expect, test } from "bun:test";
import { anilistMediaSchema } from "./map";
import { GET_MEDIA_LIVE } from "./queries";

test("the hourly refresh asks for every field its answer must have", () => {
	const ownFields = GET_MEDIA_LIVE.split("relations")[0];
	for (const [name, field] of Object.entries(anilistMediaSchema.shape)) {
		if (!field.isOptional()) {
			expect(ownFields).toMatch(new RegExp(`^\\s*${name}\\b`, "m"));
		}
	}
});

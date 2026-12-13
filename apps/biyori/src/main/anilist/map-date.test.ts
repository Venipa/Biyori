import { expect, mock, test } from "bun:test";

mock.module("electron", () => ({ app: {}, shell: {} }));
const { formatListDate, stripHtml } = await import("./map");

test("list dates keep only the parts AniList has", () => {
	expect(formatListDate({ year: 2024, month: 5, day: 3 })).toBe("2024-05-03");
	expect(formatListDate({ year: 2024, month: 5, day: null })).toBe("2024-05");
	expect(formatListDate({ year: 2024, month: null, day: null })).toBe("2024");
	expect(formatListDate({ year: null, month: 5, day: 3 })).toBeNull();
});

test("synopsis keeps paragraph breaks and decodes common entities", () => {
	expect(stripHtml("One.<br><br>\nTwo &quot;quoted&quot; &#039;x&#039; &amp;lt;")).toBe("One.\n\nTwo \"quoted\" 'x' &lt;");
});

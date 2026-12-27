import { describe, expect, it } from "bun:test";
import { orderTitleSections, storedTitleSectionOrder, TITLE_SECTIONS } from "./title-sections";

describe("orderTitleSections", () => {
	const custom = ["related", "entry", "cast", "staff", "stats", "episodes", "following", "reviews", "threads", "recommended", "matching"];

	it("keeps a stored order", () => {
		expect(orderTitleSections(custom)).toEqual(custom as never);
	});

	it("puts sections the stored order lacks behind their default neighbor", () => {
		const stored = custom.filter((id) => id !== "staff" && id !== "entry");
		const order = orderTitleSections(stored);
		expect(order[0]).toBe("entry");
		expect(order[order.indexOf("cast") + 1]).toBe("staff");
		expect(order).toHaveLength(TITLE_SECTIONS.length);
	});

	it("drops unknown and repeated ids", () => {
		expect(orderTitleSections(["related", "gone", "related"]).toSorted()).toEqual([...TITLE_SECTIONS].toSorted());
	});
});

it("stores nothing once the default order is back", () => {
	expect(storedTitleSectionOrder([...TITLE_SECTIONS])).toEqual([]);
	const moved = [...TITLE_SECTIONS].reverse();
	expect(storedTitleSectionOrder(moved)).toEqual(moved);
});

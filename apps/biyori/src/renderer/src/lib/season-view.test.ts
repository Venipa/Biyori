import { describe, expect, test } from "bun:test";
import type { SeasonItem } from "@/lib/schemas/seasons";
import {
	airStamp,
	flattenSeasonVirtualItems,
	formatPopularityCompact,
	groupSeasonItems,
	matchesSeasonFacet,
	parseSeasonLabel,
	seasonCardWidth,
	seasonGridColumns,
	seasonRowHeight,
	seasonStrip,
	seasonTilePosterWidth,
} from "./season-view";

describe("seasonCardWidth", () => {
	test("shares the leftover width out and never goes below the minimum", () => {
		// 947 px: 2 tiles of (947 - 24 - 12) / 2
		expect(seasonCardWidth("tiles", 947, seasonGridColumns("tiles", 947))).toBe(455);
		expect(seasonCardWidth("tiles", 300, 1)).toBe(416);
		expect(seasonCardWidth("images", 640, seasonGridColumns("images", 640))).toBe(194);
	});
	test("a wider tile grows its poster a little and its row with it", () => {
		expect(seasonTilePosterWidth(416)).toBe(96);
		expect(seasonTilePosterWidth(630)).toBe(120);
		expect(seasonRowHeight("tiles", 416)).toBe(12 + 170);
		expect(seasonRowHeight("images", 160)).toBe(12 + 240);
		expect(seasonRowHeight("guide", 900)).toBe(65);
	});
});

describe("seasonGridColumns", () => {
	test("fits fixed-width cards", () => {
		expect(seasonGridColumns("images", 400)).toBe(2);
		expect(seasonGridColumns("images", 640)).toBe(3);
		expect(seasonGridColumns("images", 1280)).toBe(7);
		expect(seasonGridColumns("tiles", 400)).toBe(1);
		expect(seasonGridColumns("tiles", 768)).toBe(1);
		expect(seasonGridColumns("tiles", 1280)).toBe(2);
		expect(seasonGridColumns("tiles", 900)).toBe(2);
		expect(seasonGridColumns("guide", 1400)).toBe(1);
	});
});

describe("airStamp", () => {
	test("splits a fuzzy date into a guide stub", () => {
		expect(airStamp("2026-09-05")).toEqual({ month: "SEP", day: "5" });
		expect(airStamp(null)).toBeNull();
		expect(airStamp("soon")).toBeNull();
	});
});

describe("formatPopularityCompact", () => {
	test("shortens large counts", () => {
		expect(formatPopularityCompact(0)).toBe("?");
		expect(formatPopularityCompact(840)).toBe("840");
		expect(formatPopularityCompact(1500)).toBe("1.5k");
		expect(formatPopularityCompact(12345)).toBe("12k");
	});
});

describe("groupSeasonItems", () => {
	test("groups release dates in calendar order", () => {
		const item = (id: number, startDate: string | null): SeasonItem => ({ id, startDate }) as SeasonItem;
		const groups = groupSeasonItems({
			items: [item(2, "2026-10-02"), item(1, "2026-09-05"), item(3, null), item(4, "2026-09-05")],
			groupBy: "date",
			inListIds: new Set(),
		});
		expect(groups.map((group) => ({ key: group.key, label: group.label, ids: group.items.map((entry) => entry.id) }))).toEqual([
			{ key: "2026-09-05", label: "Sep 5, 2026", ids: [1, 4] },
			{ key: "2026-10-02", label: "Oct 2, 2026", ids: [2] },
			{ key: "unknown", label: "Unknown", ids: [3] },
		]);
	});
});

describe("flattenSeasonVirtualItems", () => {
	test("emits a header then chunked rows", () => {
		const items = flattenSeasonVirtualItems(
			[
				{
					key: "airing",
					label: "Currently airing",
					items: [{ id: 1 }, { id: 2 }, { id: 3 }],
				},
			],
			2,
		);
		expect(items).toEqual([
			{ type: "header", key: "h-airing", label: "Currently airing", count: 3 },
			{ type: "row", key: "r-airing-0", items: [{ id: 1 }, { id: 2 }], last: false },
			{ type: "row", key: "r-airing-2", items: [{ id: 3 }], last: true },
		]);
	});
});

describe("parseSeasonLabel", () => {
	test("reads the stored season label", () => {
		expect(parseSeasonLabel("Fall 2026")).toEqual({ season: "FALL", seasonYear: 2026 });
		expect(parseSeasonLabel(" spring 2023 ")).toEqual({ season: "SPRING", seasonYear: 2023 });
	});
	test("rejects anything else", () => {
		expect(parseSeasonLabel("")).toBeNull();
		expect(parseSeasonLabel("2026")).toBeNull();
		expect(parseSeasonLabel("Fall")).toBeNull();
	});
});

describe("matchesSeasonFacet", () => {
	const listed = new Set([1]);
	test("splits by airing status and list membership", () => {
		const airing = { id: 1, status: "Currently airing" };
		const upcoming = { id: 2, status: "Not yet released" };
		expect(matchesSeasonFacet(airing, "airing", listed)).toBe(true);
		expect(matchesSeasonFacet(upcoming, "airing", listed)).toBe(false);
		expect(matchesSeasonFacet(upcoming, "upcoming", listed)).toBe(true);
		expect(matchesSeasonFacet(airing, "onList", listed)).toBe(true);
		expect(matchesSeasonFacet(upcoming, "notOnList", listed)).toBe(true);
		expect(matchesSeasonFacet(upcoming, "all", listed)).toBe(true);
	});
});

describe("seasonStrip", () => {
	test("wraps across years", () => {
		expect(seasonStrip("WINTER", 2027).map((item) => `${item.season} ${item.seasonYear}`)).toEqual(["SUMMER 2026", "FALL 2026", "WINTER 2027", "SPRING 2027", "SUMMER 2027"]);
	});
});

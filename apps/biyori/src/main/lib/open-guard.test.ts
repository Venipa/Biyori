import { describe, expect, test } from "bun:test";
import { isPathInsideAny, isTorrentLink } from "./open-guard";

describe("isPathInsideAny", () => {
	const roots = ["D:/Anime", "E:/Shows/Frieren"];
	test("allows roots and paths inside them", () => {
		expect(isPathInsideAny("D:/Anime", roots)).toBe(true);
		expect(isPathInsideAny("d:\\anime\\Show\\ep01.mkv", roots)).toBe(true);
	});
	test("rejects traversal, siblings and empty roots", () => {
		expect(isPathInsideAny("D:/Anime/../Windows/notepad.exe", roots)).toBe(false);
		expect(isPathInsideAny("D:/Anime2/x.exe", roots)).toBe(false);
		expect(isPathInsideAny("C:/x.exe", [""])).toBe(false);
	});
});

test("isTorrentLink only passes magnet and http(s)", () => {
	expect(isTorrentLink("magnet:?xt=urn:btih:abc")).toBe(true);
	expect(isTorrentLink("https://nyaa.si/download/1.torrent")).toBe(true);
	expect(isTorrentLink("file:///C:/x.exe")).toBe(false);
	expect(isTorrentLink("--help")).toBe(false);
	expect(isTorrentLink("ms-msdt:/id")).toBe(false);
});

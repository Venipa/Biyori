import { describe, expect, test } from "bun:test";
import { parseRssItems, torrentInfoUrl } from "./rss";

describe("torrentInfoUrl", () => {
	test("uses the guid view page instead of the torrent file", () => {
		expect(torrentInfoUrl("https://nyaa.si/view/12345", "https://nyaa.si/download/12345.torrent")).toBe("https://nyaa.si/view/12345");
	});

	test("derives a nyaa view url from a download link", () => {
		expect(torrentInfoUrl("12345", "https://nyaa.si/download/12345.torrent")).toBe("https://nyaa.si/view/12345");
	});
});

test("an enclosure length of 0 falls back to the size tag", () => {
	const xml = `<rss><channel><item><title>Show - 01</title><guid>https://nyaa.si/view/1</guid><link>https://nyaa.si/download/1.torrent</link><enclosure url="https://nyaa.si/download/1.torrent" length="0" type="application/x-bittorrent"/><nyaa:size>1.5 GiB</nyaa:size></item></channel></rss>`;
	expect(parseRssItems(xml)[0]?.fileSizeBytes).toBe(Math.round(1.5 * 1024 ** 3));
});

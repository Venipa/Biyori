import { describe, expect, test } from "bun:test";
import { cleanProcessName, cleanSiteAddress, patternParts, processOwner, siteAddressPattern } from "./recognition-catalog";

describe("custom streaming sites", () => {
	test("address drops scheme and www", () => {
		expect(cleanSiteAddress("  https://www.animex.to/watch ")).toBe("animex.to/watch");
		expect(cleanSiteAddress("animex.to/watch")).toBe("animex.to/watch");
	});

	test("address pattern matches literally", () => {
		const re = new RegExp(siteAddressPattern("animex.to/watch?id=(1)"), "i");
		expect(re.test("https://animex.to/watch?id=(1)&t=5")).toBe(true);
		expect(re.test("https://animexxto/watch?id=1")).toBe(false);
	});
});

describe("custom media players", () => {
	test("program is cleaned to the process key", () => {
		expect(cleanProcessName(" C:\\Apps\\IINA.exe ")).toBe("iina");
		expect(cleanProcessName("/usr/bin/Celluloid")).toBe("celluloid");
	});

	test("duplicate programs are found by name and path", () => {
		const own = [{ name: "Foo", process: "foo" }];
		expect(processOwner("C:\\Program Files\\mpv\\mpv.exe", own)).toEqual({ builtin: "mpv" });
		expect(processOwner("mpc-hc64.exe", own)).toEqual({ builtin: "mpc-hc" });
		expect(processOwner("chrome", own)).toEqual({ builtin: "browser" });
		expect(processOwner("D:\\tools\\FOO.exe", own)).toEqual({ custom: "Foo" });
		expect(processOwner("foo64", own)).toEqual({ custom: "Foo" });
		expect(processOwner("bar", own)).toBeNull();
	});
});

test("shows url patterns as plain address parts", () => {
	expect(patternParts("crunchyroll\\.com/")).toEqual(["crunchyroll.com/"]);
	expect(patternParts("plex\\.tv|/web/|localhost:32400")).toEqual(["plex.tv", "/web/", "localhost:32400"]);
	expect(patternParts("animenewsnetwork\\.(?:com|cc)/video/")).toEqual(["animenewsnetwork.(?:com|cc)/video/"]);
});

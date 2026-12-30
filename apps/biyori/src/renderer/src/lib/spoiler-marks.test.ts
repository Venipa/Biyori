import { expect, test } from "bun:test";
import { markSpoilers } from "./spoiler-marks";

const open = "<span class='markdown_spoiler'><span>";

test("a spoiler over several paragraphs is marked from its start to its real end", () => {
	expect(markSpoilers(`<p>a ${open}b</p><p>c</span></span> d</p>`)).toBe("<p>a <!--spoiler--><span>b</p><p>c</span><!--/spoiler--> d</p>");
});

test("spans inside a spoiler do not end it, spans outside are kept", () => {
	expect(markSpoilers(`<span>x</span>${open}a<span>b</span>c</span></span>d`)).toBe("<span>x</span><!--spoiler--><span>a<span>b</span>c</span><!--/spoiler-->d");
});

test("an unclosed spoiler stays open", () => {
	expect(markSpoilers(`${open}a</span> b`)).toBe("<!--spoiler--><span>a</span> b");
});

test("a spoiler in an escaped post is marked too", () => {
	expect(markSpoilers("a &lt;span class='markdown_spoiler'&gt;&lt;span&gt;b&lt;/span&gt;&lt;/span&gt; c")).toBe("a <!--spoiler-->b<!--/spoiler--> c");
});

test("untouched syntax counts only as a pair", () => {
	expect(markSpoilers("a ~!b!~ c")).toBe("a <!--spoiler-->b<!--/spoiler--> c");
	expect(markSpoilers("yay~! done")).toBe("yay~! done");
	expect(markSpoilers("a~!!~")).toBe("a");
});

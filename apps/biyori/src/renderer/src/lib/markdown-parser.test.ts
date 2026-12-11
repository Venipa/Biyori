import { expect, test } from "bun:test";
import { linkCommitHashes } from "./markdown-parser";

test("links short and full commit hashes in parentheses", () => {
	expect(linkCommitHashes("- fix(queue): keep updates (40fd811)")).toBe("- fix(queue): keep updates ([40fd811](https://github.com/Venipa/biyori/commit/40fd811))");
	const full = "64ca7fbf7f0c20050e92d82fbb8359687e520c94";
	expect(linkCommitHashes(`(${full})`)).toBe(`([${full}](https://github.com/Venipa/biyori/commit/${full}))`);
});

test("leaves scopes, words, links and issue refs alone", () => {
	for (const text of ["feat(hana): x", "(decade)", "[a](40fd811)", "(#7)", "(40fd81)", "(12 ms)"]) {
		expect(linkCommitHashes(text)).toBe(text);
	}
});

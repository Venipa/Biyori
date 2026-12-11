import { type EvaluateOptions, evaluate } from "@mdx-js/mdx";
import type { MDXContent } from "mdx/types";
import * as runtime from "react/jsx-runtime";
import remarkGfm from "remark-gfm";
import { REPO_URL } from "./repo";

const evaluateOptions = {
	...runtime,
	format: "md",
	remarkPlugins: [remarkGfm],
} as EvaluateOptions;

/** Release notes list commits as "(64ca7fb)"; turn those into links to the commit (needs a digit so words like "(decade)" stay text). */
export function linkCommitHashes(source: string): string {
	return source.replace(/(?<!\])\((?=[0-9a-f]*\d)([0-9a-f]{7,40})\)/g, (_, hash: string) => `([${hash}](${REPO_URL}/commit/${hash}))`);
}

export async function parseReleaseMarkdown(source: string): Promise<MDXContent> {
	const mod = await evaluate(linkCommitHashes(source), evaluateOptions);
	return mod.default;
}

export type { MDXContent };

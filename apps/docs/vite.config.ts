import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { defineConfig } from "vite";
import { listDocSlugs, resolveDocsEnv } from "./scripts/load-docs-env.mjs";

const docs = resolveDocsEnv();

const docSlugs = listDocSlugs();
const docPath = (slug: string) => (slug ? `/docs/${slug}` : "/docs");

export default defineConfig({
	base: `${docs.basePath}/`,
	define: { __DOCS__: JSON.stringify(docs) },
	server: { port: 3000 },
	// Static output dir served by GitHub Pages / `bun run start`.
	environments: { client: { build: { outDir: "out" } } },
	resolve: { tsconfigPaths: true },
	plugins: [
		fumadocsMdx(),
		tailwindcss(),
		tanstackStart({
			srcDirectory: "app",
			prerender: { enabled: true, crawlLinks: false },
			pages: [
				{ path: "/" },
				{ path: "/changelog" },
				...docSlugs.map((slug) => ({ path: docPath(slug) })),
				{ path: "/api/search" },
				{ path: "/data/releases.json" },
				{ path: "/llms.txt" },
				{ path: "/llms-full.txt" },
				{ path: "/robots.txt" },
				{ path: "/sitemap.xml" },
				...docSlugs.map((slug) => ({ path: `/llms.mdx${docPath(slug)}/content.md` })),
			],
		}),
		react(),
	],
});

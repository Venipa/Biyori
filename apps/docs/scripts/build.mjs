import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { listDocSlugs, resolveDocsEnv } from "./load-docs-env.mjs";

// `--pages`: GitHub Pages build (site URL / base path from VITE_SITE_URL or the old NEXT_PUBLIC_URL, else a local /<repo> fallback).
if (process.argv.includes("--pages")) process.env.GITHUB_PAGES = "true";
const { basePath } = resolveDocsEnv();

const vite = join(dirname(createRequire(import.meta.url).resolve("vite/package.json")), "bin/vite.js");
const build = spawnSync(process.execPath, [vite, "build"], { stdio: "inherit", env: process.env, cwd: process.cwd() });
if (build.status !== 0) process.exit(build.status ?? 1);

// Vite prerenders pages and text files. Binary images and the 404 page come from the built server directly.
const out = join(process.cwd(), "out");
const { default: server } = await import(pathToFileURL(join(process.cwd(), "dist/server/server.js")).href);
const render = async (path) => server.fetch(new Request(`http://localhost${basePath}${path}/`));

const images = ["/opengraph-image.png", "/banner.png", "/banner-small.png", ...listDocSlugs().map((slug) => `/og/docs${slug ? `/${slug}` : ""}/image.png`)];
for (const path of images) {
	const res = await render(path);
	if (!res.ok) throw new Error(`${path}: ${res.status}`);
	mkdirSync(dirname(join(out, path)), { recursive: true });
	writeFileSync(join(out, path), Buffer.from(await res.arrayBuffer()));
}

// GitHub Pages serves 404.html for unknown URLs.
const notFound = await render("/404");
if (notFound.status !== 404) throw new Error(`404 page: unexpected status ${notFound.status}`);
writeFileSync(join(out, "404.html"), await notFound.text());

writeFileSync(join(out, ".nojekyll"), "");

// a page the prerender skipped quietly must fail the build instead of deploying
const expected = ["index.html", "changelog/index.html", "api/search", "data/releases.json", ...listDocSlugs().map((slug) => `docs/${slug ? `${slug}/` : ""}index.html`)];
const missing = expected.filter((path) => !existsSync(join(out, path)));
if (missing.length > 0) {
	console.error(`[docs] prerender missed: ${missing.join(", ")}`);
	process.exit(1);
}
console.log(`[docs] wrote ${images.length} images, 404.html, .nojekyll`);

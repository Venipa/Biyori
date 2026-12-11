import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const docsRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const envFile = resolve(docsRoot, ".env.docs.local");

/**
 * Load `apps/docs/.env.docs.local` into `process.env` (does not override existing keys).
 * Vite does not load `.env.docs.local` by default — call this from vite.config / build scripts.
 */
export function loadDocsEnv() {
	if (!existsSync(envFile)) return;

	const text = readFileSync(envFile, "utf8");
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;

		const eq = line.indexOf("=");
		if (eq <= 0) continue;

		const key = line.slice(0, eq).trim();
		if (!key || process.env[key] !== undefined) continue;

		let value = line.slice(eq + 1).trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}

		process.env[key] = value;
	}
}

function readEnv(name) {
	const value = process.env[name]?.trim();
	return value && value.length > 0 ? value : undefined;
}

function parseRepoUrl(url) {
	try {
		const pathname = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
		const [owner, name] = pathname.split("/");
		if (!owner || !name) return null;
		return { owner, name };
	} catch {
		return null;
	}
}

/**
 * Derive the base path from a site URL (e.g. GitHub Pages page_url / base_url).
 * https://owner.github.io/repo/ → /repo
 * https://owner.github.io/ → ""
 */
export function basePathFromSiteUrl(url) {
	if (!url) return "";
	try {
		return new URL(url).pathname.replace(/\/+$/, "");
	} catch {
		return "";
	}
}

/**
 * Build-time site constants, injected into the app as `__DOCS__` (see vite.config.ts).
 * The site URL is read from `VITE_SITE_URL`, or the old `NEXT_PUBLIC_URL` so CI keeps working.
 */
export function resolveDocsEnv() {
	loadDocsEnv();

	const parsed = readEnv("REPO_URL") ? parseRepoUrl(readEnv("REPO_URL")) : null;
	const githubRepository = readEnv("GITHUB_REPOSITORY");
	const githubParts = githubRepository?.includes("/") ? parseRepoUrl(`https://github.com/${githubRepository}`) : null;

	const repoOwner = readEnv("REPO_OWNER") ?? parsed?.owner ?? githubParts?.owner ?? "local";
	const repoName = readEnv("REPO_NAME") ?? parsed?.name ?? githubParts?.name ?? "biyori";

	let siteUrl = readEnv("VITE_SITE_URL") ?? readEnv("NEXT_PUBLIC_URL");
	// Static Pages builds need a site URL for the base path (/repo). Local dev stays at `/`.
	if (!siteUrl && process.env.GITHUB_PAGES === "true") siteUrl = `https://local.pages/${repoName}`;

	return {
		siteUrl: siteUrl ?? "http://localhost:3000",
		basePath: basePathFromSiteUrl(siteUrl),
		repoOwner,
		repoName,
		repoTitle: readEnv("REPO_TITLE") ?? "Biyori",
		repoUrl: readEnv("REPO_URL") ?? `https://github.com/${repoOwner}/${repoName}`,
		repoBranch: readEnv("REPO_BRANCH") ?? readEnv("GITHUB_REF_NAME") ?? "master",
		repoStars: readEnv("REPO_STARS") ?? "",
		discordUrl: readEnv("DISCORD_URL") ?? readEnv("NEXT_PUBLIC_DISCORD_URL") ?? "",
	};
}

/** Every MDX page under content/docs as URL slugs ("" = docs index). */
export function listDocSlugs() {
	return readdirSync(resolve(docsRoot, "content/docs"), { recursive: true, encoding: "utf8" })
		.filter((file) => file.endsWith(".mdx"))
		.map((file) =>
			file
				.replaceAll("\\", "/")
				.replace(/\.mdx$/, "")
				.replace(/(^|\/)index$/, ""),
		);
}

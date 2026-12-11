/// <reference types="vite/client" />

/** Build-time site constants, defined in vite.config.ts from scripts/load-docs-env.mjs. */
declare const __DOCS__: {
	siteUrl: string;
	basePath: string;
	repoOwner: string;
	repoName: string;
	repoTitle: string;
	repoUrl: string;
	repoBranch: string;
	repoStars: string;
	discordUrl: string;
};

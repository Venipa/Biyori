import { createFileRoute } from "@tanstack/react-router";
import { absolutePageUrl } from "@/lib/seo";
import { changelogRoute } from "@/lib/shared";
import { source } from "@/lib/source";

function sitemap() {
	const lastModified = new Date().toISOString();
	return [
		{ url: absolutePageUrl("/"), changeFrequency: "weekly", priority: 1 },
		{ url: absolutePageUrl(changelogRoute), changeFrequency: "weekly", priority: 0.6 },
		...source.getPages().map((page) => ({ url: absolutePageUrl(page.url), changeFrequency: "monthly", priority: page.slugs.length === 0 ? 0.8 : 0.7 })),
	].map((entry) => ({ ...entry, lastModified }));
}

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: () => {
				const urls = sitemap()
					.map((e) => `<url><loc>${e.url}</loc><lastmod>${e.lastModified}</lastmod><changefreq>${e.changeFrequency}</changefreq><priority>${e.priority}</priority></url>`)
					.join("");
				return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, {
					headers: { "Content-Type": "application/xml" },
				});
			},
		},
	},
});

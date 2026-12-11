import { createFileRoute } from "@tanstack/react-router";
import { absoluteFileUrl } from "@/lib/seo";

export const Route = createFileRoute("/robots.txt")({
	server: {
		handlers: {
			GET: () => new Response(`User-Agent: *\nAllow: /\n\nSitemap: ${absoluteFileUrl("/sitemap.xml")}\n`, { headers: { "Content-Type": "text/plain" } }),
		},
	},
});

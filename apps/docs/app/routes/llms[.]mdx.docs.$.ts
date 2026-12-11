import { createFileRoute } from "@tanstack/react-router";
import { getLLMText, source } from "@/lib/source";

export const Route = createFileRoute("/llms.mdx/docs/$")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				// splat is "<slug...>/content.md"
				const page = source.getPage(params._splat?.split("/").filter(Boolean).slice(0, -1));
				if (!page) return new Response(null, { status: 404 });

				return new Response(await getLLMText(page), { headers: { "Content-Type": "text/markdown" } });
			},
		},
	},
});

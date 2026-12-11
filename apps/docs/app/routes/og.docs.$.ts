import { createFileRoute } from "@tanstack/react-router";
import { createOgImage } from "@/lib/og";
import { source } from "@/lib/source";

export const Route = createFileRoute("/og/docs/$")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				// splat is "<slug...>/image.png"
				const page = source.getPage(params._splat?.split("/").filter(Boolean).slice(0, -1));
				if (!page) return new Response(null, { status: 404 });

				return createOgImage({ title: page.data.title, description: page.data.description, url: page.url });
			},
		},
	},
});

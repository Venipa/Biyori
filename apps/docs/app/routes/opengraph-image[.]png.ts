import { createFileRoute } from "@tanstack/react-router";
import { createHomeOgImage } from "@/lib/og";

export const Route = createFileRoute("/opengraph-image.png")({
	server: { handlers: { GET: () => createHomeOgImage() } },
});

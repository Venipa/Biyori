import { createFileRoute } from "@tanstack/react-router";
import { createBannerImage } from "@/lib/og";

export const Route = createFileRoute("/banner-small.png")({
	server: { handlers: { GET: () => createBannerImage(1) } },
});

import { createFileRoute } from "@tanstack/react-router";
import { loadReleaseData } from "@/lib/releases";

// Prerendered at build time: client-side navigations read release data from here (no server on Pages).
export const Route = createFileRoute("/data/releases.json")({
	server: { handlers: { GET: async () => Response.json(await loadReleaseData()) } },
});

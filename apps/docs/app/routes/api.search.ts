import { createFileRoute } from "@tanstack/react-router";
import { createFromSource } from "fumadocs-core/search/server";
import { source } from "@/lib/source";

const search = createFromSource(source, { language: "english" });

// Exported as a static index at build time; the client searches it in the browser.
export const Route = createFileRoute("/api/search")({
	server: { handlers: { GET: () => search.staticGET() } },
});

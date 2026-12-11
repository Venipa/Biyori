import { cn } from "@/lib/cn";

/** GitHub release notes as HTML, rendered from markdown at build time (see lib/releases.ts). */
export function ReleaseNotes({ html, className }: { html: string; className?: string }) {
	// biome-ignore lint/security/noDangerouslySetInnerHtml: HTML is rendered from the repo's own release notes at build time
	return <div className={cn("prose prose-sm max-w-none [&_table]:block [&_table]:overflow-x-auto", className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

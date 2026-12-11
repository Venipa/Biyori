import { createFileRoute, Outlet } from "@tanstack/react-router";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { ChapterSeparator, HiddenTitle } from "@/components/chapter-separator";
import { SidebarPage } from "@/components/sidebar-page";
import { SiteHeader } from "@/components/site-header";
import { baseOptions } from "@/lib/layout.shared";
import { appName, docsDescription } from "@/lib/shared";
import { source } from "@/lib/source";

export const Route = createFileRoute("/_docs")({
	head: () => ({
		meta: [
			{ name: "description", content: docsDescription },
			{ property: "og:site_name", content: `${appName} Docs` },
			{ property: "og:description", content: docsDescription },
			{ name: "twitter:description", content: docsDescription },
		],
	}),
	component: Layout,
});

function Layout() {
	return (
		<>
			<SiteHeader />
			<DocsLayout
				tree={source.getPageTree()}
				{...baseOptions()}
				links={[]}
				// The floating pill is the top bar; the sidebar keeps only the page tree and the theme toggle.
				nav={{ enabled: false }}
				searchToggle={{ enabled: false }}
				slots={{ navTitle: HiddenTitle }}
				sidebar={{ collapsible: false, components: { Separator: ChapterSeparator, Item: SidebarPage } }}
				// The pill is 4rem tall and in flow: sticky sidebar and TOC start below it.
				containerProps={{ style: { "--fd-banner-height": "4rem" } as React.CSSProperties }}>
				<Outlet />
			</DocsLayout>
		</>
	);
}

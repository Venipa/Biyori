import { createFileRoute, Outlet } from "@tanstack/react-router";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { HiddenTitle, SidebarChapter } from "@/components/sidebar-chapter";
import { SidebarPage } from "@/components/sidebar-page";
import { SiteHeader } from "@/components/site-header";
import { foldChapters } from "@/lib/chapters";
import { baseOptions } from "@/lib/layout.shared";
import { appName, docsDescription } from "@/lib/shared";
import { source } from "@/lib/source";

const tree = foldChapters(source.getPageTree());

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
				tree={tree}
				{...baseOptions()}
				links={[]}
				// The site header is the top bar; the sidebar keeps only the page tree.
				nav={{ enabled: false }}
				searchToggle={{ enabled: false }}
				themeSwitch={{ enabled: false }}
				slots={{ navTitle: HiddenTitle }}
				sidebar={{ collapsible: false, components: { Folder: SidebarChapter, Item: SidebarPage } }}
				// The bar is 3.5rem tall and in flow: sticky sidebar and TOC start below it. 90rem matches the bar's content.
				containerProps={{ style: { "--fd-banner-height": "3.5rem", "--fd-layout-width": "90rem" } as React.CSSProperties }}>
				<Outlet />
			</DocsLayout>
		</>
	);
}

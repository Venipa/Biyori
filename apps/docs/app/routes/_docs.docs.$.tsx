import { createFileRoute, notFound } from "@tanstack/react-router";
import { DocsBody, DocsDescription, DocsPage, DocsTitle, MarkdownCopyButton, ViewOptionsPopover } from "fumadocs-ui/layouts/docs/page";
import { use } from "react";
import { Breadcrumb } from "@/components/breadcrumb";
import { JsonLd } from "@/components/json-ld";
import { ReadingThread } from "@/components/landing/reading-thread";
import { getMDXComponents } from "@/components/mdx";
import { PagePager } from "@/components/page-pager";
import { getBlobUrl } from "@/lib/github";
import { assetPath } from "@/lib/paths";
import { absoluteFileUrl, docPageJsonLd, docSeoTitle, pageHead } from "@/lib/seo";
import { getPageImageUrl, getPageMarkdownUrl, source } from "@/lib/source";

const slugsOf = (splat: string | undefined) => splat?.split("/").filter(Boolean) ?? [];

export const Route = createFileRoute("/_docs/docs/$")({
	loader: async ({ params }) => {
		const page = source.getPage(slugsOf(params._splat));
		if (!page) throw notFound();
		// Load the page's MDX chunk now so the body renders without suspending.
		await page.data.preload();
		return { slugs: page.slugs };
	},
	head: ({ loaderData }) => {
		const page = loaderData && source.getPage(loaderData.slugs);
		if (!page) return {};
		return pageHead({
			title: docSeoTitle(page.slugs, page.data.title),
			description: page.data.description,
			path: page.url,
			type: "article",
			image: { url: absoluteFileUrl(getPageImageUrl(page).url), width: 1200, height: 630, alt: page.data.title },
		});
	},
	component: Page,
});

function Page() {
	const { slugs } = Route.useLoaderData();
	const page = source.getPage(slugs);
	if (!page) throw notFound();

	// TOC titles are React elements (not serializable), so they come from the loaded module, not loader data.
	const { toc } = use(page.data.load());

	const MDX = page.data.body;
	const markdownUrl = assetPath(getPageMarkdownUrl(page).url);

	return (
		<DocsPage toc={toc} full={page.data.full} breadcrumb={{ enabled: false }} footer={{ enabled: false }}>
			<JsonLd data={docPageJsonLd(page)} />
			<ReadingThread />
			<Breadcrumb page={page.data.title} />
			<DocsTitle>{page.data.title}</DocsTitle>
			<DocsDescription className='mb-0'>{page.data.description}</DocsDescription>
			<div className='flex flex-row items-center gap-2 border-b pb-6'>
				<MarkdownCopyButton markdownUrl={markdownUrl} />
				<ViewOptionsPopover markdownUrl={markdownUrl} githubUrl={getBlobUrl(`apps/docs/content/docs/${page.path}`)} />
			</div>
			<DocsBody>
				<MDX components={getMDXComponents()} />
			</DocsBody>
			<PagePager />
		</DocsPage>
	);
}

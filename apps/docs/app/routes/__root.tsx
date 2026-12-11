import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { DefaultNotFound } from "fumadocs-ui/layouts/home/not-found";
import { Provider } from "@/components/provider";
import { buildChapters } from "@/lib/chapters";
import { assetPath } from "@/lib/paths";
import { channelReleases, getReleaseData } from "@/lib/releases";
import { appDescription, appName, appTagline, siteUrl } from "@/lib/shared";
import { source } from "@/lib/source";
import appCss from "../global.css?url";

const defaultTitle = `${appName} - ${appTagline}`;
const chapters = buildChapters(source.getPageTree());

export const Route = createRootRoute({
	// The nav's latest release, shared by the landing and docs layouts.
	loader: async () => {
		const { releases } = channelReleases(await getReleaseData());
		return { release: releases.stable ?? releases.beta ?? releases.alpha };
	},
	staleTime: Number.POSITIVE_INFINITY,
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
			{ title: defaultTitle },
			{ name: "description", content: appDescription },
			{ name: "application-name", content: appName },
			{ name: "robots", content: "index, follow" },
			{ name: "googlebot", content: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" },
			{ property: "og:type", content: "website" },
			{ property: "og:url", content: siteUrl },
			{ property: "og:site_name", content: appName },
			{ property: "og:title", content: defaultTitle },
			{ property: "og:description", content: appDescription },
			{ property: "og:locale", content: "en_US" },
			{ name: "twitter:card", content: "summary_large_image" },
			{ name: "twitter:title", content: defaultTitle },
			{ name: "twitter:description", content: appDescription },
		],
		links: [
			{ rel: "icon", href: assetPath("/favicon.ico") },
			{ rel: "stylesheet", href: appCss },
		],
		scripts: import.meta.env.PROD ? [{ src: "https://rybbit.venipa.net/api/script.js", defer: true, "data-site-id": "4" }] : [],
	}),
	shellComponent: RootDocument,
	component: () => <Outlet />,
	notFoundComponent: DefaultNotFound,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang='en' suppressHydrationWarning>
			<head>
				<HeadContent />
			</head>
			<body className='flex min-h-screen flex-col'>
				<Provider chapters={chapters}>{children}</Provider>
				<Scripts />
			</body>
		</html>
	);
}

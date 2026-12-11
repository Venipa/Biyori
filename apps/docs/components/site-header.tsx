import { getRouteApi } from "@tanstack/react-router";
import { SiteNav } from "@/components/site-nav";
import { getLatestReleaseUrl, getRepositoryUrl, pickPrimaryDownload } from "@/lib/github";
import { formatStarCount, repoStars, socials } from "@/lib/shared";

const rootRoute = getRouteApi("__root__");

/** Resolves the latest release (root loader) once, shared by the landing and docs layouts. */
export function SiteHeader() {
	const { release } = rootRoute.useLoaderData();
	return (
		<SiteNav
			release={release}
			downloadUrl={(release && pickPrimaryDownload(release.assets)?.browser_download_url) ?? getLatestReleaseUrl()}
			repositoryUrl={getRepositoryUrl()}
			stars={repoStars != null ? formatStarCount(repoStars) : null}
			discordUrl={socials.discord?.url ?? null}
		/>
	);
}

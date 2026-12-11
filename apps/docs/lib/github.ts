import { getRepositoryUrl, type LatestRelease, RELEASE_CHANNELS, type ReleaseChannel, resolveReleaseChannel } from "./downloads";
import { repoBranch, repoName, repoOwner } from "./shared";

export type {
	DownloadKind,
	DownloadLabel,
	DownloadPlatform,
	LatestRelease,
	ReleaseAsset,
	ReleaseChannel,
} from "./downloads";

export {
	formatBytes,
	formatReleaseDate,
	getDownloadLabel,
	getLatestReleaseUrl,
	getReleaseChannel,
	getReleasesUrl,
	getRepositoryUrl,
	groupDownloadsByPlatform,
	listUserDownloads,
	pickPrimaryDownload,
	RELEASE_CHANNEL_LABELS,
	RELEASE_CHANNELS,
	resolveReleaseChannel,
} from "./downloads";

interface GitHubReleaseResponse {
	tag_name: string;
	name: string | null;
	html_url: string;
	published_at: string;
	body: string | null;
	prerelease: boolean;
	draft: boolean;
	assets: Array<{
		name: string;
		browser_download_url: string;
		size: number;
		content_type: string;
	}>;
}

function mapRelease(data: GitHubReleaseResponse): LatestRelease {
	return {
		tag_name: data.tag_name,
		name: data.name ?? data.tag_name,
		html_url: data.html_url,
		published_at: data.published_at,
		body: data.body,
		prerelease: data.prerelease,
		draft: data.draft,
		assets: data.assets.map((asset) => ({
			name: asset.name,
			browser_download_url: asset.browser_download_url,
			size: asset.size,
			content_type: asset.content_type,
		})),
	};
}

const GITHUB_API = `https://api.github.com/repos/${repoOwner}/${repoName}`;

export function getBlobUrl(path: string): string {
	const normalized = path.replace(/^\/+/, "");
	return `${getRepositoryUrl()}/blob/${repoBranch}/${normalized}`;
}

export function getTreeUrl(path: string): string {
	const normalized = path.replace(/^\/+/, "");
	return `${getRepositoryUrl()}/tree/${repoBranch}/${normalized}`;
}

export type ChannelReleases = Record<ReleaseChannel, LatestRelease | null>;

/**
 * Latest published release per channel (stable / beta-rc / alpha), from a newest-first release list.
 * Channel comes from tag, then name, and never treats GitHub prereleases as stable.
 */
export function getLatestReleasesByChannel(releases: LatestRelease[]): ChannelReleases {
	const result: ChannelReleases = {
		stable: null,
		beta: null,
		alpha: null,
	};

	for (const release of releases) {
		const channel = resolveReleaseChannel(release);
		if (!channel || result[channel]) continue;
		result[channel] = release;
		if (RELEASE_CHANNELS.every((key) => result[key])) break;
	}

	return result;
}

/** Fetch published releases (skips drafts). Paginated. Includes prereleases by default. Server only (build time). */
export async function listReleases(options?: { maxPages?: number; includePrereleases?: boolean }): Promise<LatestRelease[]> {
	const maxPages = options?.maxPages ?? 10;
	const includePrereleases = options?.includePrereleases ?? true;
	const releases: LatestRelease[] = [];
	const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

	try {
		for (let page = 1; page <= maxPages; page += 1) {
			const res = await fetch(`${GITHUB_API}/releases?per_page=30&page=${page}`, {
				headers: {
					Accept: "application/vnd.github+json",
					"User-Agent": `${repoName}-docs`,
					...(token ? { Authorization: `Bearer ${token}` } : {}),
				},
			});
			if (!res.ok) {
				// CI: a failed fetch must fail the build, not deploy a site without downloads
				if (process.env.CI) throw new Error(`GitHub releases fetch failed (${res.status})`);
				console.warn(`[docs] GitHub releases fetch failed (${res.status} ${res.statusText}). Set GITHUB_TOKEN in .env.docs.local to lift the rate limit.`);
				break;
			}
			const batch = (await res.json()) as GitHubReleaseResponse[];
			if (!batch?.length) {
				break;
			}

			for (const item of batch) {
				if (item.draft) continue;
				if (!includePrereleases && item.prerelease) continue;
				releases.push(mapRelease(item));
			}

			if (batch.length < 30) {
				break;
			}
		}
	} catch (error) {
		if (process.env.CI) throw error;
		return releases;
	}

	return releases;
}

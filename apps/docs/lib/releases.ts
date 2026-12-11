import { createIsomorphicFn } from "@tanstack/react-start";
import { type LatestRelease, RELEASE_CHANNELS, type ReleaseChannel } from "./downloads";
import { type ChannelReleases, getLatestReleasesByChannel, listReleases } from "./github";
import { type BenchTable, parseBenchTable } from "./release-stats";

/** A release plus its notes already rendered to HTML at build time (so the client never ships the markdown pipeline). */
export interface ReleaseEntry extends LatestRelease {
	notes: string | null;
	/** Notes without the trailing "## Changes" commit list; only set on the latest release of each channel. */
	highlights?: string | null;
	/** Benchmark table parsed from the release body (latest release of each channel only). */
	bench?: BenchTable | null;
}

export interface ReleaseData {
	releases: ReleaseEntry[];
}

const HOUR = 3_600_000;
let cached: { at: number; data: Promise<ReleaseData> } | undefined;

async function renderNotes(body: string | null | undefined): Promise<string | null> {
	const text = body?.trim();
	if (!text) return null;
	const [{ renderToStaticMarkup }, { Markdown }, { remarkGfm }] = await Promise.all([
		import("react-dom/server"),
		import("fumadocs-core/content/md"),
		import("fumadocs-core/mdx-plugins/remark-gfm"),
	]);
	return renderToStaticMarkup(await Markdown({ remarkPlugins: [remarkGfm], children: text }));
}

async function buildReleaseData(): Promise<ReleaseData> {
	const list = await listReleases({ includePrereleases: true });
	const latest = new Set(Object.values(getLatestReleasesByChannel(list)).filter((release) => release != null));
	const releases = await Promise.all(
		list.map(async (release) => ({
			...release,
			body: null,
			notes: await renderNotes(release.body),
			...(latest.has(release) ? { highlights: await renderNotes(release.body?.split(/^##\s+Changes\s*$/im)[0]), bench: parseBenchTable(release.body) } : {}),
		})),
	);
	return { releases };
}

/** Server only: one GitHub fetch per hour (build or dev server), shared by every route. */
export function loadReleaseData(): Promise<ReleaseData> {
	if (!cached || Date.now() - cached.at > HOUR) cached = { at: Date.now(), data: buildReleaseData() };
	return cached.data;
}

let clientData: Promise<ReleaseData> | undefined;

/**
 * Release data for route loaders. The server renders it straight from GitHub; the static site has no server,
 * so client navigations read the `data/releases.json` file prerendered at build time.
 */
export const getReleaseData = createIsomorphicFn()
	.server(() => loadReleaseData())
	.client(() => {
		clientData ??= fetch(`${import.meta.env.BASE_URL}data/releases.json`).then((res) => {
			if (!res.ok) throw new Error(`releases.json: ${res.status}`);
			return res.json() as Promise<ReleaseData>;
		});
		return clientData;
	});

const strip = ({ notes: _notes, highlights: _highlights, bench: _bench, ...release }: ReleaseEntry): LatestRelease => release;

/** Latest release per channel (without notes) and its highlights HTML, for the landing page and the nav. */
export function channelReleases(data: ReleaseData) {
	const latest = getLatestReleasesByChannel(data.releases) as Record<ReleaseChannel, ReleaseEntry | null>;
	const releases: ChannelReleases = { stable: null, beta: null, alpha: null };
	const highlights: Record<ReleaseChannel, string | null> = { stable: null, beta: null, alpha: null };
	const bench: Record<ReleaseChannel, BenchTable | null> = { stable: null, beta: null, alpha: null };
	for (const channel of RELEASE_CHANNELS) {
		const entry = latest[channel];
		releases[channel] = entry && strip(entry);
		highlights[channel] = entry?.highlights ?? null;
		bench[channel] = entry?.bench ?? null;
	}
	return { releases, highlights, bench };
}

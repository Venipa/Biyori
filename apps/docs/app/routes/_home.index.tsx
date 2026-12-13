import { createFileRoute } from "@tanstack/react-router";
import Link from "fumadocs-core/link";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { BookOpenIcon, ScrollTextIcon, StarIcon } from "lucide-react";
import { JsonLd } from "@/components/json-ld";
import { Detect } from "@/components/landing/detect";
import { Features } from "@/components/landing/features";
import { HeroArt } from "@/components/landing/hero-art";
import { Odometer } from "@/components/landing/odometer";
import { RevealBlock, Settle } from "@/components/landing-motion";
import { HeroDownloadButton, ReleaseDownloadPanel } from "@/components/release-download-panel";
import { Zoomable } from "@/components/zoomable";
import { cn } from "@/lib/cn";
import { getLatestReleaseUrl, getRepositoryUrl, groupDownloadsByPlatform, pickPrimaryDownload } from "@/lib/github";
import { assetPath } from "@/lib/paths";
import { channelReleases, getReleaseData } from "@/lib/releases";
import { absoluteFileUrl, homeJsonLd, pageHead } from "@/lib/seo";
import { appDescription, appName, appTagline, changelogRoute, docsRoute, formatStarCount, HERO_DOWNLOAD_ID, repoStars } from "@/lib/shared";

const homeTitle = "Biyori - desktop anime list tracker";

export const Route = createFileRoute("/_home/")({
	loader: async () => channelReleases(await getReleaseData()),
	head: () =>
		pageHead({
			title: homeTitle,
			description: appDescription,
			path: "/",
			image: { url: absoluteFileUrl("/opengraph-image.png"), width: 1200, height: 630, alt: `${appName} - ${appTagline}` },
		}),
	component: HomePage,
});

const jobs = [
	{ kanji: "朝", title: "Detects", text: "Reads the player window and the file it has open.", href: `${docsRoute}/now-playing/`, tone: "bg-shu text-[#1a0706]" },
	{
		kanji: "昼",
		title: "Matches",
		text: "Hana parses the name and the series is matched on AniList, MyAnimeList or Kitsu.",
		href: `${docsRoute}/library/`,
		tone: "bg-[#17120f] text-ink",
	},
	{ kanji: "夕", title: "Fetches", text: "Torrent RSS and search feeds, filtered by your rules.", href: `${docsRoute}/torrents/`, tone: "bg-paper text-[#1a0706]" },
	{ kanji: "夜", title: "Shares", text: "Discord presence and a now-playing endpoint on 127.0.0.1.", href: `${docsRoute}/sharing/`, tone: "bg-[#2a0f0d] text-ink" },
] as const;

const ghost = cn(buttonVariants({ variant: "ghost" }), "gap-2 px-4 py-2 text-ash hover:text-ink");

function HomePage() {
	const { releases, highlights, bench } = Route.useLoaderData();
	const release = releases.stable ?? releases.beta ?? releases.alpha;
	const groups = release ? groupDownloadsByPlatform(release.assets) : null;
	const anyAsset = (groups && (groups.windows[0] ?? groups.macos[0] ?? groups.linux[0])) || (release ? pickPrimaryDownload(release.assets) : undefined);
	const downloadUrl = anyAsset?.browser_download_url ?? getLatestReleaseUrl();

	return (
		<main className='flex flex-1 flex-col bg-sumi text-ink'>
			<JsonLd data={homeJsonLd()} />

			<section className='relative isolate overflow-hidden'>
				<div className='relative mx-auto grid w-full max-w-6xl items-center gap-12 px-4 pt-14 pb-20 md:pt-24 md:pb-28 lg:grid-cols-[1.05fr_1fr] lg:gap-8'>
					<div className='relative z-10'>
						<Settle>
							<h1 className='max-w-[11ch] text-[clamp(2.75rem,9vw,5.75rem)] leading-[0.95] font-extrabold tracking-[-0.04em] text-balance'>Watch it. Biyori logs it.</h1>
							<p className='mt-6 max-w-md text-base text-pretty text-ash md:text-lg'>
								A quiet desktop anime tracker. It watches your player so you do not have to watch your list. AniList, MyAnimeList and Kitsu sync, local library, torrent feeds, on
								Windows, macOS and Linux.
							</p>
						</Settle>
						<Settle delay={0.1} className='mt-9 flex flex-wrap items-center gap-2'>
							<HeroDownloadButton
								id={HERO_DOWNLOAD_ID}
								release={release ?? null}
								fallbackUrl={downloadUrl}
								className={cn(buttonVariants({ variant: "primary" }), "gap-2 px-5 py-2.5")}
							/>
							<Link href={docsRoute} className={ghost}>
								<BookOpenIcon className='size-4' />
								Read the docs
							</Link>
						</Settle>
					</div>
					<HeroArt />
				</div>
			</section>

			<section className='mx-auto w-full max-w-6xl px-4 pt-20 pb-6 md:pt-32 md:pb-10'>
				<RevealBlock className='mb-10 grid gap-4 md:grid-cols-[1fr_1fr] md:gap-16'>
					<h2 className='text-3xl font-semibold tracking-tight text-balance md:text-5xl'>The file name takes itself apart.</h2>
					<p className='text-pretty text-ash md:pt-2 md:text-lg'>
						Release group, title, episode and quality come out of the name of the file you are playing. Biyori matches the series, confirms it with you when it is unsure, then
						writes the new progress to AniList, MyAnimeList or Kitsu.
					</p>
				</RevealBlock>
				<Detect />
			</section>

			<Odometer />

			<section aria-label='What Biyori does' className='grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4'>
				{jobs.map((job) => (
					<Link
						key={job.title}
						href={job.href}
						className={cn("group relative flex min-h-72 flex-col justify-between px-6 py-10 transition-[filter] hover:brightness-110 md:min-h-96", job.tone)}>
						<span
							aria-hidden
							className='bi-mincho text-6xl leading-none font-bold transition-transform duration-500 ease-out-expo group-hover:-translate-y-1 motion-reduce:transition-none'>
							{job.kanji}
						</span>
						<span>
							<span className='block text-2xl font-bold'>{job.title}</span>
							<span className='mt-2 block max-w-[24ch] text-pretty opacity-80'>{job.text}</span>
						</span>
					</Link>
				))}
			</section>

			<section className='mx-auto w-full max-w-6xl px-4 py-20 md:py-32'>
				<RevealBlock className='grid gap-4 md:grid-cols-[1fr_1fr] md:gap-16'>
					<h2 className='text-3xl font-semibold tracking-tight text-balance md:text-5xl'>The list you already keep, and the player next to it.</h2>
					<p className='text-pretty text-ash md:pt-2 md:text-lg'>
						Your list stays on AniList, MyAnimeList or Kitsu. The sidebar is the library you know: Watching, Done, Hold, Drop and Plan, plus History and Statistics.
					</p>
				</RevealBlock>
				<RevealBlock className='mt-10 grid gap-3 md:grid-cols-[1.4fr_1fr]'>
					<Zoomable src={assetPath("/app-1.png")} alt='Biyori watching list with progress, airing dates and scores' className='h-full w-full rounded-xl'>
						<img
							src={assetPath("/app-1.png")}
							alt='Biyori watching list with progress, airing dates and scores'
							width={1550}
							height={830}
							loading='lazy'
							className='h-full w-full rounded-xl object-cover object-left'
						/>
					</Zoomable>
					<Zoomable
						src={assetPath("/app-nowplaying-1.png")}
						alt='Biyori now playing on a matched episode, with list progress and synopsis'
						className='h-full w-full rounded-xl max-md:hidden'>
						<img
							src={assetPath("/app-nowplaying-1.png")}
							alt='Biyori now playing on a matched episode, with list progress and synopsis'
							width={1550}
							height={830}
							loading='lazy'
							className='h-full w-full rounded-xl object-cover object-left'
						/>
					</Zoomable>
				</RevealBlock>
			</section>

			<section aria-labelledby='features-title' className='mx-auto w-full max-w-6xl px-4 py-20 md:py-32'>
				<RevealBlock className='mb-10 grid gap-4 md:grid-cols-[1fr_1fr] md:gap-16'>
					<h2 id='features-title' className='text-3xl font-semibold tracking-tight text-balance md:text-5xl'>
						Everything it does, by chapter.
					</h2>
					<p className='text-pretty text-ash md:pt-2 md:text-lg'>Tags show the release a feature shipped in. Next release means it is on master and not in a tagged build yet.</p>
				</RevealBlock>
				<Features latest={releases.stable?.tag_name} />
			</section>

			<section id='download' className='mx-auto w-full max-w-6xl scroll-mt-24 px-4 pt-8 pb-28'>
				<RevealBlock className='mb-8 grid items-end gap-4 md:grid-cols-[1fr_auto] md:gap-16'>
					<div className='max-w-xl'>
						<h2 className='text-3xl font-semibold tracking-tight text-balance md:text-5xl'>Free, on every desktop.</h2>
						<p className='mt-3 text-pretty text-ash md:text-lg'>Windows, macOS and Linux builds for every release channel, straight from GitHub.</p>
					</div>
					<div className='flex flex-wrap gap-2'>
						{repoStars != null && (
							<a href={getRepositoryUrl()} target='_blank' rel='noreferrer' className={ghost} aria-label={`${formatStarCount(repoStars)} stars on GitHub`}>
								<StarIcon className='size-4 fill-current' />
								<span className='tabular-nums'>{formatStarCount(repoStars)}</span>
							</a>
						)}
						<Link href={changelogRoute} className={ghost}>
							<ScrollTextIcon className='size-4' />
							Changelog
						</Link>
					</div>
				</RevealBlock>
				<RevealBlock>
					<ReleaseDownloadPanel releases={releases} notes={highlights} bench={bench} />
				</RevealBlock>
			</section>
		</main>
	);
}

"use client";

import { ArrowUpRightIcon, DownloadIcon } from "lucide-react";
import { type ComponentProps, type KeyboardEvent, useEffect, useMemo, useState } from "react";
import { ReleaseNumbers } from "@/components/release-numbers";
import { Roll } from "@/components/roll";
import { cn } from "@/lib/cn";
import {
	type CpuArch,
	DOWNLOAD_PLATFORMS,
	type DownloadKind,
	type DownloadPlatform,
	formatBytes,
	formatReleaseDate,
	getDownloadLabel,
	getReleasesUrl,
	groupDownloadsByPlatform,
	type LatestRelease,
	listVisibleReleaseChannels,
	pickPreferredDownload,
	RELEASE_CHANNEL_LABELS,
	type ReleaseAsset,
	type ReleaseChannel,
	releaseTitle,
} from "@/lib/downloads";
import type { BenchTable } from "@/lib/release-stats";

export function detectPlatform(): DownloadPlatform {
	if (typeof navigator === "undefined") {
		return "windows";
	}

	const uaData = (
		navigator as Navigator & {
			userAgentData?: { platform?: string; architecture?: string };
		}
	).userAgentData;
	const platform = uaData?.platform?.toLowerCase();
	if (platform) {
		if (platform.includes("mac")) return "macos";
		if (platform.includes("linux")) return "linux";
		if (platform.includes("win")) return "windows";
	}

	const ua = navigator.userAgent.toLowerCase();
	if (ua.includes("mac")) return "macos";
	if (ua.includes("linux") || ua.includes("x11")) return "linux";
	return "windows";
}

export function detectCpuArch(): CpuArch {
	if (typeof navigator === "undefined") {
		return "unknown";
	}

	const uaData = (
		navigator as Navigator & {
			userAgentData?: { architecture?: string };
		}
	).userAgentData;
	const arch = uaData?.architecture?.toLowerCase();
	if (arch) {
		if (arch.includes("arm")) return "arm64";
		if (arch.includes("x86") || arch.includes("x64")) return "x64";
	}

	// Safari / older Chromium: sniff UA (best-effort).
	const ua = navigator.userAgent.toLowerCase();
	if (ua.includes("arm64") || ua.includes("aarch64")) return "arm64";
	// Apple Silicon Macs still report MacIntel in many browsers — prefer arm64 for macOS.
	if (navigator.platform === "MacIntel" && (navigator as Navigator & { maxTouchPoints?: number }).maxTouchPoints) {
		return "arm64";
	}
	if (ua.includes("mac")) return "arm64";
	return "unknown";
}

const KIND_SHORT: Record<DownloadKind, string> = {
	"windows-setup": "Installer",
	"macos-dmg": "DMG",
	"macos-pkg": "PKG",
	"macos-zip": "ZIP",
	"linux-appimage": "AppImage",
	"linux-deb": "DEB",
	"linux-rpm": "RPM",
	"linux-flatpak": "Flatpak",
	other: "File",
};

type Releases = Partial<Record<ReleaseChannel, LatestRelease | null>>;

/** Arrow keys move between the tabs / radios of a group and select them (roving tabindex). */
function arrowKeys(event: KeyboardEvent<HTMLElement>) {
	const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
	if (!step) return;
	const items = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"],[role="radio"]')];
	const next = items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length];
	if (!next) return;
	event.preventDefault();
	next.focus();
	next.click();
}

interface ReleaseDownloadPanelProps {
	releases: Releases;
	/** Release notes HTML per channel, rendered from markdown at build time. */
	notes?: Partial<Record<ReleaseChannel, string | null>>;
	/** Benchmark table per channel, parsed from the release body at build time. */
	bench?: Partial<Record<ReleaseChannel, BenchTable | null>>;
}

/** Pick 1A: the detected platform is the headline with one big button; the others sit beside it with their files. SSR renders Windows, the client swaps after detection. */
export function ReleaseDownloadPanel({ releases, notes, bench }: ReleaseDownloadPanelProps) {
	const [platform, setPlatform] = useState<DownloadPlatform>("windows");
	const [mine, setMine] = useState<DownloadPlatform | null>(null);
	const [cpuArch, setCpuArch] = useState<CpuArch>("unknown");
	const availableChannels = useMemo(() => listVisibleReleaseChannels(releases), [releases]);
	const [picked, setChannel] = useState<ReleaseChannel>(availableChannels[0] ?? "stable");
	const channel = availableChannels.includes(picked) ? picked : (availableChannels[0] ?? "stable");

	useEffect(() => {
		const detected = detectPlatform();
		setPlatform(detected);
		setMine(detected);
		setCpuArch(detectCpuArch());
	}, []);

	const release = releases[channel] ?? null;
	const groups = useMemo(() => (release ? groupDownloadsByPlatform(release.assets) : null), [release]);

	if (!release || !groups) {
		return (
			<aside className='rounded-2xl bg-[#181514] p-6'>
				<h3 className='text-xl font-semibold tracking-tight'>Release feed unavailable</h3>
				<p className='mt-2 text-sm text-ash'>Open GitHub Releases for Windows, macOS, and Linux builds.</p>
				<a href={getReleasesUrl()} target='_blank' rel='noreferrer' className={btn}>
					Browse releases
					<ArrowUpRightIcon className='size-4' />
				</a>
			</aside>
		);
	}

	/** The panel content of one platform. The other platforms are rendered hidden as sizers, so the panel (and the tabs and page around it) keeps one height whichever tab is picked. */
	const panelBody = (id: DownloadPlatform, sizer: boolean) => {
		const assets = groups[id];
		const primary = pickPreferredDownload(assets, id === "macos" ? cpuArch : null);
		const label = DOWNLOAD_PLATFORMS.find((item) => item.id === id)?.label ?? "";
		// The sizer assumes the longest suffix, so the detected CPU never changes the height.
		const arch = id === "macos" && (sizer || mine) ? (sizer || cpuArch === "arm64" ? "Apple Silicon" : cpuArch === "x64" ? "Intel" : "") : "";
		const others = assets.filter((asset) => asset !== primary);
		return (
			<>
				<p className='text-xs font-medium tracking-wide text-ash uppercase'>{mine === id ? "Your system" : "Selected"}</p>
				<h3 className='mt-1 text-[clamp(2.5rem,8vw,4.25rem)] leading-none font-extrabold tracking-[-0.04em]'>
					<Roll text={label} className='pb-[0.1em]' />
				</h3>
				<p className='mt-3 text-sm text-pretty text-ash'>
					{releaseTitle(release)}
					{arch ? ` · ${arch}` : ""}
				</p>

				{primary ? (
					<>
						<a
							href={primary.browser_download_url}
							aria-label={`Download ${primary.name}, ${formatBytes(primary.size)}`}
							className='group mt-6 flex items-center gap-3 rounded-xl bg-shu px-4 py-3.5 text-[#1a0706] transition-[filter] hover:brightness-110 md:gap-4 md:px-5 md:py-4'>
							<DownloadIcon aria-hidden className='size-5 shrink-0 md:size-6' />
							<span className='min-w-0 flex-1'>
								<span className='block text-base font-bold md:text-lg'>Download</span>
								<Roll text={primary.name} delay={0.06} className='text-xs opacity-80 md:text-sm' />
							</span>
							<Roll text={formatBytes(primary.size)} delay={0.12} className='shrink-0 font-mono text-sm font-semibold tabular-nums md:text-base' />
						</a>
						{others.length > 0 ? (
							<ul className='mt-3 divide-y divide-white/10'>
								{others.map((asset) => (
									<DownloadRow key={asset.name} asset={asset} />
								))}
							</ul>
						) : null}
					</>
				) : (
					<div className='mt-6 rounded-xl bg-white/5 px-4 py-4 text-sm'>
						<p className='font-medium'>No {label} build in this release yet</p>
						<p className='mt-1 text-pretty text-ash'>It shows up here once an installer is published to GitHub Releases.</p>
					</div>
				)}
				{sizer ? null : (
					<p role='status' className='sr-only'>
						{primary ? `${label}: ${primary.name}, ${formatBytes(primary.size)}` : `No ${label} build in this release`}
					</p>
				)}
			</>
		);
	};

	return (
		<div className='grid gap-4'>
			<aside className='overflow-hidden rounded-2xl bg-[#181514]'>
				<div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-white/10 px-5 py-3'>
					{availableChannels.length > 1 ? (
						<div role='radiogroup' aria-label='Release channel' onKeyDown={arrowKeys} className='-ml-2 flex gap-0.5'>
							{availableChannels.map((item) => (
								<button
									key={item}
									type='button'
									role='radio'
									aria-checked={item === channel}
									tabIndex={item === channel ? 0 : -1}
									onClick={() => setChannel(item)}
									className={cn(
										"cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
										item === channel ? "bg-shu/15 text-ink" : "text-ash hover:text-ink",
									)}>
									{RELEASE_CHANNEL_LABELS[item]}
								</button>
							))}
						</div>
					) : (
						<span className='text-xs font-medium text-ash'>{RELEASE_CHANNEL_LABELS[channel]}</span>
					)}
					<span className='font-mono text-xs text-ash tabular-nums'>
						{release.tag_name} · {formatReleaseDate(release.published_at)}
					</span>
				</div>

				<div className='grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]'>
					<div role='tabpanel' id='dl-panel' aria-labelledby={`dl-tab-${platform}`} className='grid p-5 md:p-8'>
						<div className='col-start-1 row-start-1 min-w-0'>{panelBody(platform, false)}</div>
						{DOWNLOAD_PLATFORMS.filter((item) => item.id !== platform).map((item) => (
							<div key={item.id} aria-hidden inert className='invisible col-start-1 row-start-1 min-w-0'>
								{panelBody(item.id, true)}
							</div>
						))}
					</div>

					<div role='tablist' aria-label='Download platform' aria-orientation='vertical' onKeyDown={arrowKeys} className='grid border-t border-white/10 lg:border-t-0 lg:border-l'>
						{DOWNLOAD_PLATFORMS.map((item) => {
							const selected = platform === item.id;
							const files = groups[item.id];
							return (
								<button
									key={item.id}
									type='button'
									role='tab'
									id={`dl-tab-${item.id}`}
									aria-selected={selected}
									aria-controls='dl-panel'
									tabIndex={selected ? 0 : -1}
									onClick={() => setPlatform(item.id)}
									className={cn(
										"relative cursor-pointer border-b border-white/10 px-5 py-4 text-left transition-colors last:border-b-0 md:px-6",
										selected ? "bg-shu/10" : "hover:bg-white/5",
									)}>
									<span aria-hidden className={cn("absolute inset-y-3 left-0 w-[3px] rounded-r bg-shu transition-opacity", selected ? "opacity-100" : "opacity-0")} />
									<span className='flex items-baseline justify-between gap-3'>
										<span className='font-semibold'>{item.label}</span>
										{mine === item.id ? <span className='text-[0.6875rem] tracking-wide text-shu uppercase'>Your system</span> : null}
									</span>
									<span className='mt-1 block text-xs text-ash tabular-nums'>
										{files.length > 0 ? files.map((asset) => `${KIND_SHORT[getDownloadLabel(asset).kind]} ${formatBytes(asset.size)}`).join(" · ") : "No build yet"}
									</span>
								</button>
							);
						})}
					</div>
				</div>

				<a
					href={release.html_url}
					target='_blank'
					rel='noreferrer'
					className='flex items-center justify-between border-t border-white/10 px-5 py-3 text-sm text-ash transition-colors hover:text-ink'>
					Release notes and all assets on GitHub
					<ArrowUpRightIcon aria-hidden className='size-3.5' />
				</a>
			</aside>

			<ReleaseNumbers bench={bench?.[channel] ?? null} notes={notes?.[channel] ?? null} tag={release.tag_name} />
		</div>
	);
}

const btn = "mt-5 inline-flex items-center gap-2 rounded-lg bg-white/10 px-4 py-2 text-sm font-medium transition-colors hover:bg-white/15";

function DownloadRow({ asset }: { asset: ReleaseAsset }) {
	const label = getDownloadLabel(asset);

	return (
		<li>
			<a href={asset.browser_download_url} className='group flex items-center gap-3 py-2.5 text-sm'>
				<span className='min-w-0 flex-1'>
					<span className='block font-medium transition-colors group-hover:text-shu'>{label.title}</span>
					<span className='block truncate text-xs text-ash'>{asset.name}</span>
				</span>
				<span className='shrink-0 font-mono text-xs text-ash tabular-nums'>{formatBytes(asset.size)}</span>
				<DownloadIcon aria-hidden className='size-4 shrink-0 text-ash transition-colors group-hover:text-shu' />
			</a>
		</li>
	);
}

/** Hero CTA: server renders the generic link, the client swaps in the visitor's platform build. Every label it can show is stacked in one cell, so the button keeps the width of the longest and nothing beside it moves when the label swaps. */
export function HeroDownloadButton({ release, fallbackUrl, short, ...props }: { release: LatestRelease | null; fallbackUrl: string; short?: boolean } & ComponentProps<"a">) {
	const [pick, setPick] = useState<{ url: string; label: string } | null>(null);

	useEffect(() => {
		if (!release) return;
		const platform = detectPlatform();
		const asset = pickPreferredDownload(groupDownloadsByPlatform(release.assets)[platform], platform === "macos" ? detectCpuArch() : null);
		const label = DOWNLOAD_PLATFORMS.find((item) => item.id === platform)?.label;
		if (asset && label) setPick({ url: asset.browser_download_url, label });
	}, [release]);

	const labels = short ? ["Download"] : [release ? `Download ${release.tag_name}` : "Download latest", ...DOWNLOAD_PLATFORMS.map((item) => `Download for ${item.label}`)];
	const current = short ? "Download" : pick ? `Download for ${pick.label}` : labels[0];

	return (
		<a {...props} href={pick?.url ?? fallbackUrl}>
			<DownloadIcon className={short ? "size-3.5" : "size-4"} />
			<span className='grid'>
				{labels.map((text) => (
					<span key={text} className={cn("col-start-1 row-start-1 text-center", text !== current && "invisible")}>
						{text}
					</span>
				))}
			</span>
		</a>
	);
}

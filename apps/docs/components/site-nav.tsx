"use client";

import { usePathname } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { FullSearchTrigger, SearchTrigger } from "fumadocs-ui/layouts/shared/slots/search-trigger";
import { ChevronRightIcon, MenuIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useChapters } from "@/components/chapters";
import { DiscordIcon, GitHubIcon } from "@/components/icons";
import { NavCurtain } from "@/components/nav-curtain";
import { HeroDownloadButton } from "@/components/release-download-panel";
import { Seal } from "@/components/seal";
import { findChapter } from "@/lib/chapters";
import { cn } from "@/lib/cn";
import type { LatestRelease } from "@/lib/downloads";
import { changelogRoute, docsRoute, HERO_DOWNLOAD_ID } from "@/lib/shared";

interface SiteNavProps {
	release: LatestRelease | null;
	downloadUrl: string;
	repositoryUrl: string;
	stars: string | null;
	discordUrl: string | null;
}

const isOn = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

function NavLink({ href, active, spring, children }: { href: string; active: boolean; spring: object; children: ReactNode }) {
	return (
		<Link
			href={href}
			aria-current={active ? "page" : undefined}
			className='relative rounded-full px-3 py-1.5 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground aria-[current=page]:text-fd-foreground'>
			{active ? <motion.span layoutId='nav-dot' transition={spring} aria-hidden className='absolute inset-s-1/2 top-0 -ms-[3px] size-1.5 rounded-full bg-shu' /> : null}
			{children}
		</Link>
	);
}

/** One floating pill for landing and docs: seal, links, red dot on the active link, spring motion on transforms only. */
export function SiteNav({ release, downloadUrl, repositoryUrl, stars, discordUrl }: SiteNavProps) {
	const reduce = useReducedMotion();
	const spring = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 380, damping: 32 };
	const pathname = usePathname();
	const chapters = useChapters();
	const isDocs = isOn(pathname, docsRoute);
	const chapter = isDocs ? findChapter(chapters, pathname) : undefined;
	const page = chapter?.items.find((item) => item.url.replace(/\/+$/, "") === pathname.replace(/\/+$/, ""));
	const version = release?.tag_name ?? null;
	const [scrolled, setScrolled] = useState(false);
	// No hero button on the page (changelog, docs) means the CTA is always shown.
	const [heroVisible, setHeroVisible] = useState(true);
	const [menu, setMenu] = useState(false);
	const menuButton = useRef<HTMLButtonElement>(null);
	const closeMenu = useCallback(() => setMenu(false), []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: re-run on navigation to find the new page's hero button
	useEffect(() => {
		const onScroll = () => setScrolled(window.scrollY > 40);
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		const hero = document.getElementById(HERO_DOWNLOAD_ID);
		if (!hero) {
			setHeroVisible(false);
			return () => window.removeEventListener("scroll", onScroll);
		}
		setHeroVisible(true);
		const observer = new IntersectionObserver(([entry]) => setHeroVisible(entry?.isIntersecting ?? false));
		observer.observe(hero);
		return () => {
			window.removeEventListener("scroll", onScroll);
			observer.disconnect();
		};
	}, [pathname]);

	// The curtain is the drawer below this width; docs has more in the bar, so it keeps the menu longer.
	const menuOnly = isDocs ? "lg:hidden" : "md:hidden";
	const barOnly = isDocs ? "max-lg:hidden" : "max-md:hidden";
	const curtainLinks = [
		{ label: "Docs", href: docsRoute },
		{ label: "Changelog", href: changelogRoute },
		{ label: "GitHub", href: repositoryUrl, external: true },
		...(discordUrl ? [{ label: "Discord", href: discordUrl, external: true }] : []),
	];

	return (
		<header className='pointer-events-none sticky top-0 z-40 h-16 px-3 pt-3 print:hidden'>
			<nav aria-label='Main' className='pointer-events-auto relative isolate mx-auto grid h-11 max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-2'>
				<motion.span
					aria-hidden
					initial={false}
					animate={{ opacity: scrolled || isDocs ? 1 : 0, scaleX: scrolled || isDocs ? 1 : 1.03 }}
					transition={spring}
					className='absolute inset-0 -z-10 rounded-full border border-fd-border bg-fd-background/75 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.45)] backdrop-blur-xl'
				/>

				<div className='flex min-w-0 items-center gap-1'>
					<Seal className='shrink-0' />
					{isDocs ? (
						<nav aria-label='Breadcrumb' className='ms-2 hidden min-w-0 items-center gap-1 text-sm text-fd-muted-foreground xl:flex'>
							<Link href={docsRoute} className='rounded-full px-1.5 py-1 transition-colors hover:text-fd-foreground'>
								Docs
							</Link>
							{chapter ? (
								<>
									<ChevronRightIcon aria-hidden className='size-3.5 shrink-0' />
									<span className='shrink-0 whitespace-nowrap'>
										{chapter.kanji ? (
											<span aria-hidden className='me-1 font-[family-name:var(--font-mincho)] text-shu'>
												{chapter.kanji}
											</span>
										) : null}
										{chapter.name}
									</span>
								</>
							) : null}
							{page ? (
								<>
									<ChevronRightIcon aria-hidden className='size-3.5 shrink-0' />
									<span aria-current='page' className='truncate font-medium text-fd-foreground'>
										{page.name}
									</span>
								</>
							) : null}
						</nav>
					) : (
						<div className={cn("ms-1 flex items-center", barOnly)}>
							<NavLink href={docsRoute} active={false} spring={spring}>
								Docs
							</NavLink>
							<NavLink href={changelogRoute} active={isOn(pathname, changelogRoute)} spring={spring}>
								Changelog
							</NavLink>
						</div>
					)}
				</div>

				<div className='flex justify-center'>{isDocs ? <FullSearchTrigger hideIfDisabled className='w-64 max-md:hidden [&]:rounded-full' /> : null}</div>

				<div className='flex items-center justify-end gap-1'>
					{isDocs ? (
						<div className={cn("flex items-center", barOnly)}>
							<NavLink href={docsRoute} active spring={spring}>
								Docs
							</NavLink>
							<NavLink href={changelogRoute} active={false} spring={spring}>
								Changelog
							</NavLink>
						</div>
					) : null}
					<SearchTrigger hideIfDisabled className={cn("rounded-full text-fd-muted-foreground hover:text-fd-foreground", isDocs && "md:hidden")} />
					{version ? (
						<Link
							href={changelogRoute}
							className='hidden rounded-full border border-fd-border px-2 py-0.5 font-mono text-[11px] text-fd-muted-foreground tabular-nums transition-colors hover:text-fd-foreground sm:inline'>
							{version}
						</Link>
					) : null}
					<a
						href={repositoryUrl}
						target='_blank'
						rel='noreferrer'
						aria-label={stars ? `GitHub, ${stars} stars` : "GitHub"}
						className='inline-flex items-center gap-1.5 rounded-full px-2 py-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground max-sm:hidden'>
						<GitHubIcon className='size-4' />
						{stars ? <span className='text-xs tabular-nums'>{stars}</span> : null}
					</a>
					{discordUrl && isDocs ? (
						<a
							href={discordUrl}
							target='_blank'
							rel='noreferrer'
							aria-label='Discord'
							className='rounded-full px-2 py-1.5 text-fd-muted-foreground transition-colors hover:text-fd-foreground max-lg:hidden'>
							<DiscordIcon className='size-4' />
						</a>
					) : null}
					{!isDocs ? (
						<motion.div
							initial={false}
							animate={{ opacity: heroVisible ? 0 : 1, x: heroVisible ? 12 : 0, width: heroVisible ? 0 : "auto" }}
							transition={spring}
							className={cn("overflow-hidden", barOnly)}
							aria-hidden={heroVisible || undefined}
							inert={heroVisible}>
							<HeroDownloadButton
								release={release}
								fallbackUrl={downloadUrl}
								short
								className={cn(buttonVariants({ variant: "primary" }), "ms-1 gap-1.5 rounded-full px-3 py-1.5 text-sm whitespace-nowrap")}
							/>
						</motion.div>
					) : null}
					<button
						ref={menuButton}
						type='button'
						aria-label='Open menu'
						aria-expanded={menu}
						aria-controls='site-curtain'
						aria-haspopup='dialog'
						onClick={() => setMenu(true)}
						className={cn("grid size-9 place-items-center rounded-full text-fd-foreground transition-colors hover:bg-fd-accent", menuOnly)}>
						<MenuIcon className='size-5' />
					</button>
				</div>
			</nav>
			<NavCurtain
				open={menu}
				onClose={closeMenu}
				closeAt={isDocs ? 1024 : 768}
				returnFocus={menuButton}
				links={curtainLinks}
				pathname={pathname}
				chapters={isDocs ? chapters : undefined}
				cta={
					<HeroDownloadButton
						release={release}
						fallbackUrl={downloadUrl}
						className={cn(buttonVariants({ variant: "primary" }), "w-full justify-center gap-2 rounded-lg px-4 py-3 text-[0.9375rem]")}
					/>
				}
			/>
		</header>
	);
}

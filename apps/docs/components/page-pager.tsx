"use client";

import { usePathname, useRouter } from "fumadocs-core/framework";
import Link from "fumadocs-core/link";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { useChapters } from "@/components/chapters";
import { normalizePath } from "@/lib/chapters";
import { cn } from "@/lib/cn";

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

/** Floating bottom pill replacing the prev/next footer. J = previous page, K = next page. */
export function PagePager() {
	const reduce = useReducedMotion();
	const chapters = useChapters();
	const pathname = usePathname();
	const router = useRouter();
	const { open: searchOpen } = useSearchContext();
	const [shown, setShown] = useState(false);
	const pages = useMemo(() => chapters.flatMap((c) => c.items), [chapters]);
	const index = pages.findIndex((p) => normalizePath(p.url) === normalizePath(pathname));
	const prev = index > 0 ? pages[index - 1] : undefined;
	const next = index >= 0 ? pages[index + 1] : undefined;

	// biome-ignore lint/correctness/useExhaustiveDependencies: re-measure scroll on navigation
	useEffect(() => {
		const onScroll = () => setShown(window.scrollY > 240 || document.documentElement.scrollHeight - window.innerHeight < 320);
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("resize", onScroll);
		return () => {
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", onScroll);
		};
	}, [pathname]);

	useEffect(() => {
		if (searchOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || typing(e.target) || document.querySelector("[role=dialog]")) return;
			const target = e.key === "j" ? prev : e.key === "k" ? next : undefined;
			if (target) router.push(target.url);
		};
		document.addEventListener("keydown", onKey);
		return () => document.removeEventListener("keydown", onKey);
	}, [searchOpen, prev, next, router]);

	if (index < 0) return null;
	const side = "flex min-w-0 items-center gap-2 rounded-full px-3 py-2 text-sm text-fd-muted-foreground transition-colors hover:text-fd-foreground";
	return (
		<motion.nav
			aria-label='Page navigation'
			initial={false}
			animate={{ opacity: shown ? 1 : 0, y: shown ? 0 : 24 }}
			transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }}
			inert={!shown}
			className='fixed inset-x-0 bottom-4 z-30 mx-auto grid h-12 w-[min(32rem,calc(100%-1.5rem))] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center rounded-full border border-fd-border bg-fd-popover/90 px-1.5 shadow-[0_12px_40px_-12px_rgb(0_0_0/0.6)] backdrop-blur-xl print:hidden'>
			{prev ? (
				<Link href={prev.url} rel='prev' className={cn(side, "justify-self-start")}>
					<kbd className='hidden rounded border border-fd-border px-1.5 font-mono text-[11px] sm:inline'>J</kbd>
					<ChevronLeftIcon aria-hidden className='size-4 shrink-0 sm:hidden' />
					<span className='truncate'>{prev.name}</span>
				</Link>
			) : (
				<span />
			)}
			<div aria-hidden className='hidden gap-[3px] sm:flex'>
				{pages.map((p, i) => (
					<i key={p.url} className={cn("h-2 w-2.5 rounded-sm", i <= index ? "bg-shu" : "bg-fd-border", i === index && "bi-cell")} />
				))}
			</div>
			{next ? (
				<Link href={next.url} rel='next' className={cn(side, "justify-self-end text-fd-foreground")}>
					<span className='truncate'>{next.name}</span>
					<kbd className='hidden rounded border border-fd-border px-1.5 font-mono text-[11px] sm:inline'>K</kbd>
					<ChevronRightIcon aria-hidden className='size-4 shrink-0 sm:hidden' />
				</Link>
			) : (
				<span />
			)}
		</motion.nav>
	);
}

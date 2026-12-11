"use client";

import Link from "fumadocs-core/link";
import { useSearchContext } from "fumadocs-ui/contexts/search";
import { XIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Seal } from "@/components/seal";
import type { Chapter } from "@/lib/chapters";
import { findChapter, normalizePath } from "@/lib/chapters";
import { cn } from "@/lib/cn";

export interface CurtainLink {
	label: string;
	href: string;
	external?: boolean;
}

interface NavCurtainProps {
	open: boolean;
	onClose: () => void;
	/** Viewport width (px) at which the desktop bar takes over and the curtain closes itself. */
	closeAt: number;
	returnFocus: RefObject<HTMLElement | null>;
	links: CurtainLink[];
	pathname: string;
	/** Docs page tree, shown under the links on docs pages. */
	chapters?: Chapter[];
	cta: ReactNode;
}

const FOCUSABLE = "a[href],button:not([disabled]),input,[tabindex]:not([tabindex='-1'])";
const inkEase = [0.2, 0.8, 0.2, 1] as const;

/** Mobile ink curtain: full-height sumi sheet, staggered numbered links, self-drawing shu circle. Also the docs drawer. */
export function NavCurtain({ open, onClose, closeAt, returnFocus, links, pathname, chapters, cta }: NavCurtainProps) {
	const reduce = useReducedMotion();
	const panel = useRef<HTMLDivElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const { setOpenSearch } = useSearchContext();
	const [mounted, setMounted] = useState(false);
	useEffect(() => setMounted(true), []);

	useEffect(() => {
		if (!open) return;
		const trigger = returnFocus.current;
		closeRef.current?.focus();
		const overflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				e.preventDefault();
				onClose();
			} else if (e.key === "Tab" && panel.current) {
				const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
				const first = items[0];
				const last = items[items.length - 1];
				if (!first || !last) return;
				if (!panel.current.contains(document.activeElement)) {
					e.preventDefault();
					first.focus();
				} else if (e.shiftKey && document.activeElement === first) {
					e.preventDefault();
					last.focus();
				} else if (!e.shiftKey && document.activeElement === last) {
					e.preventDefault();
					first.focus();
				}
			}
		};
		const media = matchMedia(`(min-width: ${closeAt}px)`);
		const onMedia = () => media.matches && onClose();
		document.addEventListener("keydown", onKey);
		media.addEventListener("change", onMedia);
		return () => {
			document.removeEventListener("keydown", onKey);
			media.removeEventListener("change", onMedia);
			document.body.style.overflow = overflow;
			trigger?.focus();
		};
	}, [open, onClose, closeAt, returnFocus]);

	const listVariants = { show: { transition: reduce ? {} : { delayChildren: 0.18, staggerChildren: 0.07 } } };
	const rowVariants = reduce
		? { hide: {}, show: {} }
		: { hide: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 320, damping: 30 } } };

	if (!mounted) return null;
	return createPortal(
		<AnimatePresence>
			{open ? (
				<motion.div
					ref={panel}
					id='site-curtain'
					role='dialog'
					aria-modal='true'
					aria-label='Menu'
					initial={reduce ? { opacity: 0 } : { y: "-100%" }}
					animate={reduce ? { opacity: 1 } : { y: 0 }}
					exit={reduce ? { opacity: 0 } : { y: "-100%" }}
					transition={{ duration: reduce ? 0.12 : 0.5, ease: inkEase }}
					className='dark fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#0e0c0c] px-6 pt-4 pb-6 text-[#f4ece6]'>
					<svg aria-hidden viewBox='0 0 100 100' className='pointer-events-none absolute -right-24 -bottom-16 size-[26rem] opacity-50'>
						<motion.path
							d='M52 8C26 6 8 26 10 52c2 26 24 42 48 38 22-4 34-24 30-44'
							fill='none'
							stroke='#ea3a2f'
							strokeWidth={7}
							strokeLinecap='round'
							initial={{ pathLength: reduce ? 1 : 0 }}
							animate={{ pathLength: 1 }}
							transition={{ duration: 0.9, delay: 0.25, ease: inkEase }}
						/>
					</svg>
					<div className='relative flex items-center justify-between'>
						<Seal />
						<button
							ref={closeRef}
							type='button'
							aria-label='Close menu'
							onClick={onClose}
							className='grid size-10 place-items-center rounded-lg border border-[#f4ece6]/15 transition-colors hover:bg-white/5'>
							<XIcon className='size-5' />
						</button>
					</div>
					<button
						type='button'
						onClick={() => {
							onClose();
							setOpenSearch(true);
						}}
						className='relative mt-6 flex items-center gap-2 rounded-lg border border-[#f4ece6]/15 px-3 py-2.5 text-start text-sm text-[#b9aea6] transition-colors hover:bg-white/5'>
						Search the docs
					</button>
					<div className='relative -mx-1 mt-2 min-h-0 flex-1 overflow-y-auto px-1'>
						<motion.ol initial='hide' animate='show' variants={listVariants} className='list-none'>
							{links.map((link, i) => {
								const active = !link.external && (normalizePath(pathname) === link.href || pathname.startsWith(`${link.href}/`));
								return (
									<motion.li key={link.href} variants={rowVariants} className='border-b border-[#f4ece6]/10'>
										<Link
											href={link.href}
											onClick={link.external ? undefined : onClose}
											target={link.external ? "_blank" : undefined}
											rel={link.external ? "noreferrer" : undefined}
											aria-current={active ? "page" : undefined}
											className='flex items-baseline gap-4 py-2 text-4xl leading-tight font-bold tracking-tight transition-colors hover:text-shu aria-[current=page]:text-shu'>
											<small className='font-mono text-xs font-normal text-shu'>{String(i + 1).padStart(2, "0")}</small>
											{link.label}
										</Link>
									</motion.li>
								);
							})}
						</motion.ol>
						{chapters?.length ? (
							<nav aria-label='Docs pages' className='mt-6'>
								{chapters.map((chapter) => (
									<div key={chapter.name} className='mb-4'>
										<p className='bi-chapter' data-current={findChapter(chapters, pathname) === chapter ? "" : undefined}>
											{chapter.kanji ? <span aria-hidden>{chapter.kanji}</span> : null}
											{chapter.name}
										</p>
										<ul className='mt-1 list-none'>
											{chapter.items.map((item) => {
												const active = normalizePath(item.url) === normalizePath(pathname);
												return (
													<li key={item.url}>
														<Link
															href={item.url}
															onClick={onClose}
															aria-current={active ? "page" : undefined}
															className={cn(
																"relative block rounded-md py-2 ps-6 pe-2 text-[0.9375rem] text-[#b9aea6] transition-colors hover:text-[#f4ece6]",
																"aria-[current=page]:text-[#f4ece6]",
															)}>
															{active ? <span aria-hidden className='absolute inset-s-2 top-1/2 -mt-[3px] size-1.5 rounded-full bg-shu' /> : null}
															{item.name}
														</Link>
													</li>
												);
											})}
										</ul>
									</div>
								))}
							</nav>
						) : null}
					</div>
					<div className='relative mt-4'>{cta}</div>
				</motion.div>
			) : null}
		</AnimatePresence>,
		document.body,
	);
}

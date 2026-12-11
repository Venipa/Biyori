"use client";

import { Check } from "lucide-react";
import { type MotionValue, motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { assetPath } from "@/lib/paths";
import { useReducedAfterMount } from "./use-reduced";

// Cover art: AniList (third party), 480px WebP copies in public/season.
const SHOWS = [
	{ title: "Kaiju No. 8", n: 12, img: "kaiju-no-8", w: 480, h: 678 },
	{ title: "Dungeon Meshi", n: 24, img: "dungeon-meshi", w: 480, h: 653 },
	{ title: "Tokyo Revengers: Santen Sensou-hen", n: 13, img: "tokyo-revengers", w: 480, h: 696 },
	{ title: "Tsuihou Sareta Tensei Juukishi", n: 26, img: "tsuihou-juukishi", w: 480, h: 679 },
] as const;
const HOLDS = [2, 2, 2, 6]; // scroll "episodes" spent resting on each show; the last one holds on the tally
const TOTAL = SHOWS.reduce((a, s) => a + s.n, 0);
const UNITS = TOTAL + HOLDS.reduce((a, h) => a + h, 0);
const last = SHOWS.length - 1;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ease = (t: number) => t * t * (3 - 2 * t);
const pad = (n: number) => String(Math.round(n)).padStart(2, "0");

type Beat = { s: number; v: number; h: number; sw: number };
/** Scroll progress -> active show s, episodes watched v, hold h (0..1) and the swap to the next show sw (0..1). */
function timeline(p: number): Beat {
	let u = clamp(p) * UNITS;
	for (let i = 0; i < SHOWS.length; i++) {
		const n = SHOWS[i].n;
		const h = HOLDS[i];
		if (u < n + h || i === last) {
			if (u < n) {
				const f = Math.min(n - 1, Math.floor(u));
				return { s: i, v: f + ease(u - f), h: 0, sw: 0 };
			}
			const ht = clamp((u - n) / h);
			return { s: i, v: n, h: ht, sw: i === last ? 0 : ease(clamp((ht - 0.5) / 0.5)) };
		}
		u -= n + h;
	}
	return { s: last, v: SHOWS[last].n, h: 1, sw: 0 };
}

function RollItem({ i, sp, reduce, children }: { i: number; sp: MotionValue<number>; reduce: boolean; children: React.ReactNode }) {
	const y = useTransform(sp, (s) => `${(i - s) * 100}%`);
	return (
		<motion.span aria-hidden style={{ y: reduce ? `${(i - last) * 100}%` : y }} className='absolute inset-x-0 top-0 block truncate'>
			{children}
		</motion.span>
	);
}

function Poster({ i, beat, sp, fin, reduce }: { i: number; beat: MotionValue<Beat>; sp: MotionValue<number>; fin: MotionValue<number>; reduce: boolean }) {
	const show = SHOWS[i];
	const d = useTransform(sp, (s) => Math.min(1, Math.abs(i - s))); // distance from the active slot, 0..1
	const opacity = useTransform([sp, fin], ([s, f]: number[]) => 1 - 0.55 * Math.min(1, Math.abs(i - s)) * (1 - f));
	const cid = `poster-clip-${i}`;
	const pr = useTransform(beat, (b) => (i < b.s ? 1 : i === b.s ? b.v / show.n : 0));
	const dash = useTransform(pr, (x) => 100 - 100 * x);
	const done = useTransform(beat, (b) => (i < b.s || (i === b.s && b.v >= show.n && b.h > 0.15) ? 1 : 0));
	return (
		<motion.div
			// slot offset and scale are plain CSS (axis, sizes and scale come from the vars on the stage) so the reduced-motion layouts need no JS
			style={{
				...(reduce ? { opacity: 1 } : { opacity, "--d": d, "--fin": fin }),
				left: `calc(var(--step) * var(--hx) * ${i} - var(--pw) / 2)`,
				top: `calc(var(--step) * var(--vy) * ${i} - var(--ph) / 2)`,
			}}
			className='absolute h-(--ph) w-(--pw) shrink-0 scale-[calc((var(--sa)_-_var(--sd)*var(--d))*(1_-_0.1*var(--fin)))] will-change-transform motion-reduce:static motion-reduce:scale-100 motion-reduce:max-sm:h-auto motion-reduce:max-sm:w-[calc(50%-0.375rem)] motion-reduce:max-sm:aspect-[22/31]'>
			{/* real-px SVG (no viewBox scaling): a 6px stroke centred on the edge and clipped to the same rounded rect is exactly the 3px border */}
			<svg aria-hidden className='absolute inset-0 size-full'>
				<clipPath id={cid}>
					<rect width='100%' height='100%' rx='10' />
				</clipPath>
				<g clipPath={`url(#${cid})`}>
					<rect width='100%' height='100%' rx='10' className='fill-none stroke-[#2a2422] stroke-6' />
					<motion.rect
						width='100%'
						height='100%'
						rx='10'
						pathLength='100'
						strokeDasharray={100}
						style={{ strokeDashoffset: reduce ? 0 : dash }}
						className='fill-none stroke-shu stroke-6'
					/>
				</g>
			</svg>
			<img
				src={assetPath(`/season/${show.img}.webp`)}
				alt={show.title}
				width={show.w}
				height={show.h}
				loading='lazy'
				decoding='async'
				className='absolute inset-[3px] size-[calc(100%-6px)] rounded-[7px] object-cover'
			/>
			<motion.span
				aria-hidden
				style={{ opacity: reduce ? 1 : done }}
				className='absolute -top-2 -right-2 grid size-6 place-items-center rounded-full bg-shu text-white transition-opacity duration-200 motion-reduce:transition-none'>
				<Check className='size-3.5' strokeWidth={3} />
			</motion.span>
		</motion.div>
	);
}

/** Scroll turns a poster strip: each show's ring fills, the title rolls in, the season ends on a tally. Static end state under reduced motion. */
export function Odometer() {
	const reduce = useReducedAfterMount();
	const ref = useRef<HTMLDivElement>(null);
	const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
	const beat = useTransform(scrollYProgress, timeline);
	const sp = useTransform(beat, (b) => b.s + b.sw);
	const fin = useTransform(beat, (b) => (b.s === last ? clamp((b.h - 0.3) / 0.5) : 0));
	const slide = useTransform(sp, (s) => `translate(calc(var(--step) * var(--hx) * ${-s}), calc(var(--step) * var(--vy) * ${-s}))`);
	const [live, setLive] = useState({ s: 0, ep: 0 });
	useMotionValueEvent(scrollYProgress, "change", (p) => {
		const b = timeline(p);
		// hold the finished count until the swap is half done, then the next show starts at 0
		const ep = b.sw > 0.5 ? 0 : Math.round(b.v);
		const s = b.sw > 0.5 ? b.s + 1 : b.s;
		setLive((o) => (o.s === s && o.ep === ep ? o : { s, ep }));
	});
	const cur = reduce ? last : live.s;
	const ep = reduce ? SHOWS[last].n : live.ep;

	return (
		<div ref={ref} className='h-[350vh] motion-reduce:h-auto'>
			{/* layout from the media query, not JS: a post-mount swap shifted the page */}
			<div className='sticky top-0 flex min-h-svh flex-col justify-center pt-[clamp(4.5rem,9svh,5rem)] pb-[clamp(1rem,7svh,4rem)] motion-reduce:static motion-reduce:min-h-0 motion-reduce:py-6 [--hx:1] [--ph:clamp(220px,34.5svh,310px)] [--pw:calc(var(--ph)*22/31)] [--sa:1.1] [--sd:0.3] [--step:calc(var(--ph)*0.935)] [--vy:0] max-sm:[--hx:0] max-sm:[--ph:calc(var(--pw)*1.41)] max-sm:[--pw:clamp(140px,24svh,200px)] max-sm:[--sa:1] max-sm:[--sd:0.34] max-sm:[--step:calc(var(--ph)*0.833)] max-sm:[--vy:1]'>
				<div className='mx-auto w-full max-w-6xl px-4 text-center'>
					<h2 className='text-3xl font-semibold tracking-tight text-balance text-ink md:text-5xl'>A whole season, logged while you watched it.</h2>
				</div>
				<div className='relative mt-[clamp(1rem,4svh,2.5rem)] h-[calc(var(--ph)*1.4)] overflow-hidden max-sm:mt-3 max-sm:h-[calc(var(--ph)*1.55)] max-sm:[mask-image:linear-gradient(#0000,#000_9%,#000_91%,#0000)] motion-reduce:h-auto motion-reduce:max-sm:h-auto motion-reduce:overflow-visible motion-reduce:max-sm:[mask-image:none]'>
					<motion.div
						style={reduce ? undefined : { transform: slide }}
						className='absolute top-1/2 left-1/2 size-0 will-change-transform motion-reduce:static motion-reduce:flex motion-reduce:size-auto motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-4 motion-reduce:px-4 motion-reduce:max-sm:gap-3'>
						{SHOWS.map((s, i) => (
							<Poster key={s.img} i={i} beat={beat} sp={sp} fin={fin} reduce={reduce} />
						))}
					</motion.div>
				</div>
				<div
					role='img'
					aria-label={`${SHOWS[cur].title}, episode ${ep} of ${SHOWS[cur].n}`}
					className='mx-auto mt-[clamp(0.75rem,3svh,1.5rem)] w-full max-w-6xl px-4 text-center tabular-nums'>
					<div aria-hidden className='relative mx-auto h-[1.4em] max-w-[34ch] overflow-hidden text-lg font-bold text-ink sm:text-2xl'>
						{SHOWS.map((s, i) => (
							<RollItem key={s.img} i={i} sp={sp} reduce={reduce}>
								{s.title}
							</RollItem>
						))}
					</div>
					<p aria-hidden className='mt-2 text-sm text-ash'>
						episode <b className='inline-block w-[2ch] text-right text-ink'>{pad(ep)}</b> of{" "}
						<span className='relative inline-block h-[1.4em] w-[2ch] overflow-hidden text-left align-bottom'>
							{SHOWS.map((s, i) => (
								<RollItem key={s.img} i={i} sp={sp} reduce={reduce}>
									{s.n}
								</RollItem>
							))}
						</span>
					</p>
				</div>
				<motion.p style={{ opacity: reduce ? 1 : fin }} className='mx-auto mt-[clamp(0.5rem,2svh,1rem)] min-h-[3em] px-4 sm:min-h-[1.5em] text-center text-sm text-ink'>
					{TOTAL} episodes across {SHOWS.length} shows, logged while you watched.
				</motion.p>
			</div>
		</div>
	);
}

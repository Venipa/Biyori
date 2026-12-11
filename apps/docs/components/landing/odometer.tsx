"use client";

import { Check } from "lucide-react";
import { type MotionValue, motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { assetPath } from "@/lib/paths";
import { useReducedAfterMount } from "./use-reduced";

// Cover art: AniList (third party), 230px WebP copies in public/season.
const SHOWS = [
	{ title: "Kaiju No. 8", n: 12, img: "kaiju-no-8", w: 230, h: 325 },
	{ title: "Dungeon Meshi", n: 24, img: "dungeon-meshi", w: 230, h: 313 },
	{ title: "Tokyo Revengers: Santen Sensou-hen", n: 13, img: "tokyo-revengers", w: 230, h: 334 },
	{ title: "Tsuihou Sareta Tensei Juukishi", n: 26, img: "tsuihou-juukishi", w: 230, h: 326 },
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
	const scale = useTransform([sp, fin], ([s, f]: number[]) => (1.25 - 0.45 * Math.min(1, Math.abs(i - s))) * (1 - 0.1 * f));
	const opacity = useTransform([sp, fin], ([s, f]: number[]) => 1 - 0.55 * Math.min(1, Math.abs(i - s)) * (1 - f));
	const pr = useTransform(beat, (b) => (i < b.s ? 1 : i === b.s ? b.v / show.n : 0));
	const dash = useTransform(pr, (x) => 100 - 100 * x);
	const done = useTransform(beat, (b) => (i < b.s || (i === b.s && b.v >= show.n && b.h > 0.15) ? 1 : 0));
	return (
		<motion.div
			// the slot offset is plain CSS so the reduced-motion row needs no JS
			style={{ ...(reduce ? { scale: 1, opacity: 1 } : { scale, opacity }), left: `calc(var(--step) * ${i} - var(--pw) / 2)` }}
			className='absolute top-[calc(var(--ph)/-2)] h-(--ph) w-(--pw) shrink-0 will-change-transform motion-reduce:static'>
			<svg aria-hidden viewBox='0 0 100 140' preserveAspectRatio='none' className='absolute inset-0 size-full overflow-visible'>
				<rect x='1.5' y='1.5' width='97' height='137' rx='8' pathLength='100' vectorEffect='non-scaling-stroke' className='fill-none stroke-[#2a2422] stroke-[3]' />
				<motion.rect
					x='1.5'
					y='1.5'
					width='97'
					height='137'
					rx='8'
					pathLength='100'
					vectorEffect='non-scaling-stroke'
					strokeDasharray={100}
					style={{ strokeDashoffset: reduce ? 0 : dash }}
					className='fill-none stroke-shu stroke-[3]'
				/>
			</svg>
			<img
				src={assetPath(`/season/${show.img}.webp`)}
				alt={show.title}
				width={show.w}
				height={show.h}
				loading='lazy'
				decoding='async'
				className='absolute inset-[3px] size-[calc(100%-6px)] rounded-md object-cover'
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
	const slide = useTransform(sp, (s) => `translateX(calc(var(--step) * ${-s}))`);
	const [live, setLive] = useState({ s: 0, ep: 0 });
	useMotionValueEvent(scrollYProgress, "change", (p) => {
		const b = timeline(p);
		const ep = Math.round(b.v * (1 - b.sw));
		const s = b.sw > 0.5 ? b.s + 1 : b.s;
		setLive((o) => (o.s === s && o.ep === ep ? o : { s, ep }));
	});
	const cur = reduce ? last : live.s;
	const ep = reduce ? SHOWS[last].n : live.ep;

	return (
		<div ref={ref} className='h-[350vh] motion-reduce:h-auto'>
			{/* layout from the media query, not JS: a post-mount swap shifted the page */}
			<div className='sticky top-0 flex min-h-svh flex-col justify-center py-16 motion-reduce:static motion-reduce:min-h-0 motion-reduce:py-6 [--ph:154px] [--pw:110px] [--step:150px] max-sm:[--ph:112px] max-sm:[--pw:80px] max-sm:[--step:104px]'>
				<div className='mx-auto w-full max-w-6xl px-4 text-center'>
					<h2 className='text-3xl font-semibold tracking-tight text-balance text-ink md:text-5xl'>A whole season, logged while you watched it.</h2>
				</div>
				<div className='relative mt-10 h-[calc(var(--ph)*1.5)] overflow-hidden motion-reduce:h-auto motion-reduce:overflow-visible'>
					<motion.div
						style={reduce ? undefined : { transform: slide }}
						className='absolute top-1/2 left-1/2 size-0 will-change-transform motion-reduce:static motion-reduce:flex motion-reduce:size-auto motion-reduce:flex-wrap motion-reduce:justify-center motion-reduce:gap-4 motion-reduce:px-4'>
						{SHOWS.map((s, i) => (
							<Poster key={s.img} i={i} beat={beat} sp={sp} fin={fin} reduce={reduce} />
						))}
					</motion.div>
				</div>
				<div role='img' aria-label={`${SHOWS[cur].title}, episode ${ep} of ${SHOWS[cur].n}`} className='mx-auto mt-6 w-full max-w-6xl px-4 text-center tabular-nums'>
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
				<motion.p style={{ opacity: reduce ? 1 : fin }} className='mx-auto mt-4 min-h-[1.5em] px-4 text-center text-sm text-ink'>
					{TOTAL} episodes across {SHOWS.length} shows, logged while you watched.
				</motion.p>
			</div>
		</div>
	);
}

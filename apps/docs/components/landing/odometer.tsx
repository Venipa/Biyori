"use client";

import { motion, useMotionValueEvent, useScroll, useTransform } from "motion/react";
import { useRef, useState } from "react";
import { useReducedAfterMount } from "./use-reduced";

const EPISODES = 24;
const ease = (t: number) => t * t * (3 - 2 * t);
const beats = [
	{ title: "Sousou no Frieren", line: "Watched in mpv. Biyori reads the file name and finds the series." },
	{ title: "Dungeon Meshi", line: "The match is confirmed, then the new progress is written to your list." },
	{ title: "Kaiju No. 8", line: "Your Watching list is already up to date when you close the player." },
] as const;

/** Pick 3C: scroll turns a rolling two-digit episode counter. Static end state under reduced motion. */
export function Odometer() {
	const reduce = useReducedAfterMount();
	const ref = useRef<HTMLDivElement>(null);
	const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
	const [beat, setBeat] = useState(0);
	const [ep, setEp] = useState(0);

	// op: fractional episode with a snap between whole numbers
	const op = useTransform(scrollYProgress, (p) => {
		const v = Math.min(1, Math.max(0, p)) * EPISODES;
		const f = Math.min(EPISODES - 1, Math.floor(v));
		return v >= EPISODES ? EPISODES : f + ease(v - f);
	});
	const onesY = useTransform(op, (o) => `${-(o / 30) * 100}%`);
	const tensY = useTransform(op, (o) => {
		const t = Math.floor(o / 10) + ease(Math.max(0, Math.min(1, (o % 10) - 9)));
		return `${-(t / 3) * 100}%`;
	});
	const rail = useTransform(scrollYProgress, [0, 1], [0, 1]);

	useMotionValueEvent(scrollYProgress, "change", (p) => {
		setEp(Math.round(Math.min(1, Math.max(0, p)) * EPISODES));
		setBeat(Math.min(2, Math.floor(Math.min(0.999, Math.max(0, p)) * 3)));
	});

	const digits = (n: number, count: number) =>
		Array.from({ length: count }, (_, i) => (
			// biome-ignore lint/suspicious/noArrayIndexKey: static digit strip
			<b key={i} className='block h-[1em] font-black'>
				{i % n}
			</b>
		));
	const b = reduce ? 2 : beat;

	return (
		<div ref={ref} className={reduce ? "" : "h-[260vh]"}>
			<div className={reduce ? "py-6" : "sticky top-0 flex min-h-svh items-center py-16"}>
				<div className='mx-auto grid w-full max-w-6xl items-center gap-8 px-4 lg:grid-cols-[auto_1fr] lg:gap-20'>
					<div
						role='img'
						aria-label={`Episode ${reduce ? EPISODES : ep} of ${EPISODES}`}
						className='flex h-[1em] gap-1 overflow-hidden text-[clamp(7rem,30vw,16rem)] leading-none font-black tracking-[-0.05em] text-shu tabular-nums'>
						<div className='h-[1em] w-[0.62em] overflow-hidden'>
							<motion.div style={reduce ? { y: "-66.6667%" } : { y: tensY }} className='will-change-transform'>
								{digits(3, 3)}
							</motion.div>
						</div>
						<div className='h-[1em] w-[0.62em] overflow-hidden'>
							<motion.div style={reduce ? { y: "-13.3333%" } : { y: onesY }} className='will-change-transform'>
								{digits(10, 30)}
							</motion.div>
						</div>
					</div>
					<div className='min-w-0'>
						<h2 className='text-3xl font-semibold tracking-tight text-balance text-ink md:text-5xl'>A whole season, logged while you watched it.</h2>
						<div className='mt-6 h-2 overflow-hidden rounded-full bg-[#2a2422]'>
							<motion.i className='block h-full origin-left bg-shu' style={{ scaleX: reduce ? 1 : rail }} />
						</div>
						<p className='mt-4 text-sm text-ash'>
							<b className='text-ink'>{beats[b]?.title}</b> &middot; episode {reduce ? EPISODES : ep} of {EPISODES}
						</p>
						<p className='mt-2 min-h-[3lh] max-w-md text-pretty text-ash'>{beats[b]?.line}</p>
					</div>
				</div>
			</div>
		</div>
	);
}

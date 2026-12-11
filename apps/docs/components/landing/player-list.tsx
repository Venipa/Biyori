"use client";

import { useInView } from "motion/react";
import { useRef } from "react";

const rows = [
	{ title: "Dungeon Meshi", ep: "ep 12 / 24" },
	{ title: "Kaiju No. 8", ep: "ep 3 / 12" },
] as const;

/** Hero pick 4C: a player stand-in feeds the tracker list. Loops only while visible. */
export function PlayerList() {
	const ref = useRef<HTMLDivElement>(null);
	const live = useInView(ref, { amount: 0.3 });

	return (
		<div ref={ref} data-live={live} className='relative z-10 mx-auto flex w-full max-w-md flex-col lg:mx-0 lg:ml-auto'>
			<div className='overflow-hidden rounded-xl bg-[#14100f] ring-1 ring-white/5'>
				<div className='flex items-center gap-1.5 px-3 pt-2.5 pb-1 text-xs text-ash'>
					<i className='size-2 rounded-full bg-[#3a3331]' />
					<i className='size-2 rounded-full bg-[#3a3331]' />
					<i className='size-2 rounded-full bg-[#3a3331]' />
					<span className='ml-1.5'>mpv</span>
				</div>
				<p className='truncate px-3 text-xs text-ash'>[SubsPlease] Sousou no Frieren - 07 (1080p).mkv</p>
				<p className='px-3 pt-10 pb-6 text-center text-sm text-ink sm:text-base'>&ldquo;I will see it with my own eyes.&rdquo;</p>
				<div className='mx-3 mb-3 h-1 overflow-hidden rounded-full bg-[#2c2523]'>
					<div className='bi-anim bi-scrub h-full w-full rounded-full bg-shu' />
				</div>
			</div>

			<div aria-hidden className='relative mx-auto h-9 w-px overflow-hidden bg-shu/30'>
				<span className='bi-anim bi-beam absolute inset-x-0 top-0 h-3/4 bg-shu' />
			</div>

			<ul className='flex flex-col gap-1.5 text-sm'>
				<li className='relative flex items-center justify-between overflow-hidden rounded-lg bg-[#1b1716] px-3.5 py-2.5 text-ash'>
					<span aria-hidden className='bi-anim bi-hl absolute inset-0 bg-[#3a1613]' />
					<b className='relative font-semibold text-ink'>Sousou no Frieren</b>
					<span className='relative grid tabular-nums'>
						<span className='bi-anim bi-hl-out col-start-1 row-start-1 text-right'>ep 6 / 28</span>
						<span className='bi-anim bi-hl col-start-1 row-start-1 text-right text-white'>ep 7 / 28</span>
					</span>
				</li>
				{rows.map((r) => (
					<li key={r.title} className='flex items-center justify-between rounded-lg bg-[#1b1716] px-3.5 py-2.5 text-ash'>
						<b className='font-semibold text-ink'>{r.title}</b>
						<span className='tabular-nums'>{r.ep}</span>
					</li>
				))}
			</ul>
			<p className='mt-3 text-right text-xs text-ash/70'>Stand-in drawing, not a screenshot. Series names are samples.</p>
		</div>
	);
}

"use client";

import { ChevronDownIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { ReleaseNotes } from "@/components/release-notes";
import type { BenchRow, BenchTable } from "@/lib/release-stats";

const GROW = { duration: 0.7, ease: [0.16, 1, 0.3, 1] as const };

/** Bars start full in the static markup; in view they grow from zero (transform only, instant under reduced motion). */
function Bar({ width, className }: { width: number; className: string }) {
	const off = useReducedMotion() === true;
	return (
		<span className='block h-2 rounded-full bg-white/5'>
			<motion.i
				className={`block h-full origin-left rounded-full ${className}`}
				style={{ width: `${width * 100}%` }}
				initial={false}
				whileInView={{ scaleX: [0, 1] }}
				viewport={{ once: true, amount: "some" }}
				transition={off ? { duration: 0 } : GROW}
			/>
		</span>
	);
}

function Row({ row, beforeLabel, afterLabel }: { row: BenchRow; beforeLabel: string; afterLabel: string }) {
	return (
		<li className='grid gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto]'>
			<span className='min-w-0 text-sm font-medium text-pretty'>{row.label}</span>
			{row.pill ? (
				<span className='w-fit rounded-full bg-shu/15 px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-shu sm:order-none sm:justify-self-end'>{row.pill}</span>
			) : null}
			<div className='grid gap-1.5 sm:col-span-2'>
				<div className='grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-3'>
					<Bar width={1} className='bg-ash/50' />
					<span className='text-right font-mono text-xs text-ash tabular-nums'>
						<span className='sr-only'>{beforeLabel}: </span>
						{row.before}
					</span>
				</div>
				<div className='grid grid-cols-[minmax(0,1fr)_5.5rem] items-center gap-3'>
					<Bar width={row.ratio} className='bg-shu' />
					<span className='text-right font-mono text-xs font-semibold tabular-nums'>
						<span className='sr-only'>{afterLabel}: </span>
						{row.after}
					</span>
				</div>
			</div>
		</li>
	);
}

/** Pick 2B: the numbers from the release's benchmark table as tiles and bars; without a table, the rendered highlights. */
export function ReleaseNumbers({ bench, notes, tag }: { bench: BenchTable | null; notes: string | null; tag: string }) {
	if (!bench) {
		return notes ? (
			<section aria-label={`What's new in ${tag}`} className='rounded-2xl bg-[#181514] p-5 text-ash md:p-8'>
				<h3 className='mb-3 font-semibold text-ink'>What&apos;s new in {tag}</h3>
				<ReleaseNotes html={notes} />
			</section>
		) : null;
	}

	const tiles = bench.rows.filter((row) => row.factor != null).slice(0, 3);

	return (
		<section aria-label={`What's new in ${tag}`} className='rounded-2xl bg-[#181514] p-5 md:p-8'>
			<h3 className='text-xl font-semibold tracking-tight text-balance md:text-2xl'>{bench.title ?? `What's new in ${tag}`}</h3>
			{bench.caption ? <p className='mt-2 max-w-2xl text-sm text-pretty text-ash'>{bench.caption}. Red is the new build.</p> : null}

			{tiles.length > 0 ? (
				<ul className='mt-6 grid gap-3 sm:grid-cols-3'>
					{tiles.map((row) => (
						<li key={row.label} className='rounded-xl bg-white/5 p-4'>
							<span className='block text-5xl leading-none font-black tracking-[-0.04em] text-shu tabular-nums'>{row.factor}x</span>
							<span className='mt-3 block text-sm font-medium text-pretty'>{row.label}</span>
							<span className='mt-1 block font-mono text-xs text-ash tabular-nums'>
								{row.before} to {row.after}
							</span>
						</li>
					))}
				</ul>
			) : null}

			<ul className='mt-4 divide-y divide-white/10'>
				{bench.rows.map((row) => (
					<Row key={row.label} row={row} beforeLabel={bench.beforeLabel} afterLabel={bench.afterLabel} />
				))}
			</ul>

			{notes ? (
				<details className='group mt-2 border-t border-white/10 pt-3'>
					<summary className='flex cursor-pointer list-none items-center gap-2 rounded text-sm font-medium text-ash transition-colors hover:text-ink [&::-webkit-details-marker]:hidden'>
						All notes
						<ChevronDownIcon aria-hidden className='size-3.5 transition-transform group-open:rotate-180' />
					</summary>
					<div className='mt-3 text-ash'>
						<ReleaseNotes html={notes} />
					</div>
				</details>
			) : null}
		</section>
	);
}

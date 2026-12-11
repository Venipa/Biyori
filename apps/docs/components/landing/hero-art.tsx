"use client";

import { motion } from "motion/react";
import { useReducedAfterMount } from "./use-reduced";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** Red enso, vertical 日和 and the hanko seal. Transform and opacity only. */
export function HeroArt() {
	const off = useReducedAfterMount();

	return (
		<div aria-hidden className='pointer-events-none absolute inset-0'>
			<motion.svg
				viewBox='0 0 100 100'
				className='absolute -top-10 -right-28 size-[30rem] opacity-25 sm:-right-16 sm:opacity-60 lg:-top-6 lg:right-16 lg:size-[38rem] lg:opacity-100'
				initial={off ? false : { opacity: 0, rotate: -24, scale: 0.94 }}
				animate={{ opacity: 1, rotate: 0, scale: 1 }}
				transition={{ duration: off ? 0 : 1.6, ease: EASE }}>
				<g fill='none' stroke='#ea3a2f' strokeLinecap='round'>
					<path d='M52 8C26 6 8 26 10 52c2 26 24 42 48 38 22-4 34-24 30-44' strokeWidth='7' />
					<path d='M52 10C28 10 12 28 13 50c2 22 22 36 44 33' strokeWidth='3' opacity='.6' />
				</g>
			</motion.svg>
			<motion.div
				className='bi-mincho absolute top-2 right-4 text-5xl leading-none font-bold text-ink [writing-mode:vertical-rl] sm:text-7xl lg:top-4 lg:right-0 lg:text-[7rem]'
				initial={off ? false : { opacity: 0, y: 12 }}
				animate={{ opacity: 1, y: 0 }}
				transition={{ duration: off ? 0 : 0.9, delay: off ? 0 : 0.4, ease: EASE }}>
				日和
			</motion.div>
			<motion.div
				className='bi-mincho absolute top-[8.5rem] right-5 grid size-11 place-items-center rounded-md bg-shu text-lg leading-none font-bold text-white [writing-mode:vertical-rl] sm:top-[11rem] sm:size-14 sm:text-2xl lg:top-[21rem] lg:right-2 lg:size-[4.4rem] lg:text-3xl'
				initial={off ? false : { opacity: 0, scale: 1.7, rotate: 4 }}
				animate={{ opacity: 1, scale: 1, rotate: -6 }}
				transition={{ duration: off ? 0 : 0.45, delay: off ? 0 : 1.1, ease: EASE }}>
				日和
			</motion.div>
		</div>
	);
}

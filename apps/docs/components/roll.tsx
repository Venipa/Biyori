"use client";

import { AnimatePresence, motion } from "motion/react";
import { useReducedAfterMount } from "@/components/landing/use-reduced";
import { cn } from "@/lib/cn";

/**
 * Text that rolls up when it changes, like the landing odometer: the old line leaves up, the new one comes in
 * from below. Transform and opacity only; instant under reduced motion. Decorative: give the parent an aria-label.
 */
export function Roll({ text, delay = 0, className }: { text: string; delay?: number; className?: string }) {
	const reduce = useReducedAfterMount();
	const transition = { duration: reduce ? 0 : 0.45, delay: reduce ? 0 : delay, ease: [0.16, 1, 0.3, 1] as const };

	return (
		<span aria-hidden className={cn("grid grid-cols-[minmax(0,1fr)] overflow-hidden leading-[1.25]", className)}>
			<AnimatePresence initial={false}>
				<motion.span
					key={text}
					className='col-start-1 row-start-1 truncate'
					initial={{ y: "100%", opacity: 0 }}
					animate={{ y: 0, opacity: 1 }}
					exit={{ y: "-100%", opacity: 0 }}
					transition={transition}>
					{text}
				</motion.span>
			</AnimatePresence>
		</span>
	);
}

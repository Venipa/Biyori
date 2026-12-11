"use client";

import Link from "fumadocs-core/link";
import { ArrowRightIcon } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { type Feature, featureChapters } from "@/lib/features";
import { isUnreleased } from "@/lib/release-tag";
import { useReducedAfterMount } from "./use-reduced";

function Tag({ since, latest }: { since?: string; latest?: string | null }) {
	if (!since) return null;
	const next = isUnreleased(since, latest);
	return (
		<span
			className={cn(
				"shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium whitespace-nowrap",
				next ? "border border-dashed border-shu/70 text-shu" : "bg-white/8 text-ash",
			)}>
			{next ? "Next release" : since}
		</span>
	);
}

function Item({ item, latest }: { item: Feature; latest?: string | null }) {
	return (
		<li className='flex items-start justify-between gap-3 py-3.5'>
			<span className='min-w-0'>
				<span className='block font-medium text-pretty'>{item.name}</span>
				<span className='mt-0.5 block text-sm text-pretty text-ash'>{item.line}</span>
			</span>
			<Tag since={item.since} latest={latest} />
		</li>
	);
}

/** Pick 3C: chapter index (一 to 五) with a red marker that springs between chapters. All panels are in the markup; one is shown. */
export function Features({ latest }: { latest?: string | null }) {
	const [active, setActive] = useState(0);
	const reduce = useReducedAfterMount();

	const move = (event: React.KeyboardEvent<HTMLElement>) => {
		const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
		if (!step) return;
		event.preventDefault();
		const next = (active + step + featureChapters.length) % featureChapters.length;
		setActive(next);
		document.getElementById(`feat-tab-${featureChapters[next].id}`)?.focus();
	};

	return (
		<div className='grid gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] lg:gap-12'>
			<LayoutGroup id='feature-chapters'>
				<div role='tablist' aria-label='Feature chapters' aria-orientation='vertical' onKeyDown={move} className='grid grid-cols-5 gap-1 lg:grid-cols-1 lg:gap-0'>
					{featureChapters.map((chapter, i) => {
						const selected = i === active;
						return (
							<button
								key={chapter.id}
								type='button'
								role='tab'
								id={`feat-tab-${chapter.id}`}
								aria-selected={selected}
								aria-controls={`feat-panel-${chapter.id}`}
								tabIndex={selected ? 0 : -1}
								onClick={() => setActive(i)}
								className={cn(
									"relative flex min-w-0 cursor-pointer flex-col items-center gap-1 px-1 py-3 text-center transition-colors lg:flex-row lg:gap-4 lg:px-5 lg:py-4 lg:text-left",
									selected ? "text-ink" : "text-ash hover:text-ink",
								)}>
								{selected ? (
									<motion.span
										layoutId='feature-marker'
										aria-hidden
										className='absolute inset-x-1 bottom-0 h-[3px] rounded bg-shu lg:inset-x-auto lg:inset-y-2 lg:left-0 lg:h-auto lg:w-[3px]'
										transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 32 }}
									/>
								) : null}
								<span aria-hidden className={cn("bi-mincho text-2xl leading-none lg:text-3xl", selected ? "text-shu" : "")}>
									{chapter.kanji}
								</span>
								<span className='text-xs font-medium lg:text-base lg:font-semibold'>{chapter.name}</span>
							</button>
						);
					})}
				</div>
			</LayoutGroup>

			{/* Panels share one grid cell: the box keeps the height of the tallest chapter, so the tabs and the page below stay put when one is picked. */}
			<div className='grid content-start'>
				{featureChapters.map((chapter, i) => (
					<div
						key={chapter.id}
						role='tabpanel'
						id={`feat-panel-${chapter.id}`}
						aria-labelledby={`feat-tab-${chapter.id}`}
						data-on={i === active ? "" : undefined}
						className={cn("bi-panel col-start-1 row-start-1", i !== active && "invisible")}>
						<h3 className='text-2xl font-semibold tracking-tight text-balance md:text-3xl'>{chapter.title}</h3>
						<ul className='mt-4 divide-y divide-white/10 border-y border-white/10'>
							{chapter.items.map((item) => (
								<Item key={item.name} item={item} latest={latest} />
							))}
						</ul>
						<Link href={chapter.href} className='group mt-5 inline-flex items-center gap-2 text-sm font-medium text-ash transition-colors hover:text-ink'>
							Read the {chapter.name.toLowerCase()} docs
							<ArrowRightIcon aria-hidden className='size-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none' />
						</Link>
					</div>
				))}
			</div>
		</div>
	);
}

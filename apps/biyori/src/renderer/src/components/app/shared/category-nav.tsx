import { t } from "@biyori/translations/react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { LayoutGroup, motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { cn } from "@/mainview/lib/utils";

const pillSpring = { type: "spring", stiffness: 420, damping: 32 } as const;

export type CategoryNavItem = {
	id: string;
	label: string;
};

type CategoryNavProps = {
	items: readonly CategoryNavItem[];
	value: string;
	onValueChange: (id: string) => void;
	"aria-label": string;
	layoutId?: string;
	/** Hide the scroll chevrons when the nav is known to fit its row. */
	arrows?: boolean;
	/** Tight padding for a bordered segmented control. */
	compact?: boolean;
};

export function measureOverflow(el: HTMLElement): { left: boolean; right: boolean } {
	const max = el.scrollWidth - el.clientWidth;
	return { left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 };
}

export function edgeMask(overflow: { left: boolean; right: boolean }): React.CSSProperties | undefined {
	if (!overflow.left && !overflow.right) {
		return undefined;
	}
	const mask = `linear-gradient(to right, ${overflow.left ? "transparent 0, transparent 1rem, black 2.5rem" : "black 0"}, ${overflow.right ? "black calc(100% - 2.5rem), transparent calc(100% - 1rem), transparent 100%" : "black 100%"})`;
	return { maskImage: mask, WebkitMaskImage: mask };
}

export function CategoryNav({ items, value, onValueChange, "aria-label": ariaLabel, layoutId = "category-nav", arrows = true, compact = false }: CategoryNavProps) {
	const scrollerRef = useRef<HTMLDivElement>(null);
	const [overflow, setOverflow] = useState({ left: false, right: false });

	useLayoutEffect(() => {
		const el = scrollerRef.current;
		if (!el) {
			return;
		}
		const update = () => {
			setOverflow(measureOverflow(el));
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		// tabs can change width without the scroller resizing (root font size change)
		for (const child of el.children) {
			observer.observe(child);
		}
		el.addEventListener("scroll", update, { passive: true });
		return () => {
			observer.disconnect();
			el.removeEventListener("scroll", update);
		};
	}, []);

	useLayoutEffect(() => {
		const root = scrollerRef.current;
		const tab = root?.querySelector(`[data-card="${CSS.escape(value)}"]`);
		if (!root || !(tab instanceof HTMLElement)) {
			return;
		}
		const tabBox = tab.getBoundingClientRect();
		const rootBox = root.getBoundingClientRect();
		if (tabBox.left < rootBox.left) {
			root.scrollBy({ left: tabBox.left - rootBox.left - 8, behavior: "smooth" });
			return;
		}
		if (tabBox.right > rootBox.right) {
			root.scrollBy({ left: tabBox.right - rootBox.right + 8, behavior: "smooth" });
		}
	}, [value]);

	return (
		<div className='relative min-w-0'>
			<LayoutGroup id={layoutId}>
				<nav aria-label={ariaLabel} className='relative min-w-0'>
					{/* chevrons float over the edges, so showing one never moves the tabs; the mask fades tabs under them */}
					<ScrollArea
						gutter={!arrows}
						className={cn("h-auto min-w-0", arrows && "[&_[data-slot=scroll-area-scrollbar]]:hidden")}
						viewportClassName='flex min-w-0'
						viewportRef={scrollerRef}
						viewportStyle={arrows ? edgeMask(overflow) : undefined}>
						{items.map((item) => {
							const isActive = item.id === value;
							return (
								<button
									key={item.id}
									type='button'
									aria-current={isActive ? "true" : undefined}
									className={cn(
										"relative shrink-0 text-sm font-medium transition-colors",
										compact ? "px-2.5 py-1" : "px-3 py-2",
										isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
									)}
									data-card={item.id}
									onClick={() => {
										onValueChange(item.id);
									}}>
									{isActive ? (
										<motion.span layoutId='pill' aria-hidden className={cn("absolute rounded-md bg-muted", compact ? "inset-0" : "inset-x-1 inset-y-1")} transition={pillSpring} />
									) : null}
									<span className='relative z-10 truncate'>{item.label}</span>
								</button>
							);
						})}
					</ScrollArea>
				</nav>
			</LayoutGroup>
			{arrows ? (
				<Button
					type='button'
					variant='ghost'
					size='icon-xs'
					tabIndex={overflow.left ? undefined : -1}
					aria-hidden={!overflow.left || undefined}
					className={cn("absolute inset-y-0 left-0 z-20 my-auto transition-opacity duration-150", overflow.left ? "opacity-100" : "pointer-events-none opacity-0")}
					aria-label={t("settings.nav.scrollLeft")}
					onClick={() => {
						scrollerRef.current?.scrollBy({ left: -160, behavior: "smooth" });
					}}>
					<ChevronLeftIcon />
				</Button>
			) : null}
			{arrows ? (
				<Button
					type='button'
					variant='ghost'
					size='icon-xs'
					tabIndex={overflow.right ? undefined : -1}
					aria-hidden={!overflow.right || undefined}
					className={cn("absolute inset-y-0 right-0 z-20 my-auto transition-opacity duration-150", overflow.right ? "opacity-100" : "pointer-events-none opacity-0")}
					aria-label={t("settings.nav.scrollRight")}
					onClick={() => {
						scrollerRef.current?.scrollBy({ left: 160, behavior: "smooth" });
					}}>
					<ChevronRightIcon />
				</Button>
			) : null}
		</div>
	);
}

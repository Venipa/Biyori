import { useTranslation } from "@biyori/translations/react";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { type ReactElement, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { edgeMask, measureOverflow } from "@/mainview/components/app/shared/category-nav";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { cn } from "@/mainview/lib/utils";

/** Horizontal scroller without a scrollbar: edge fades plus chevron buttons that show only while there is more to see. */
export function ChevronScroller({
	children,
	className,
	arrowTop = "top-1/2",
	iconSize = "icon-sm",
	iconClass,
	step = 248,
}: {
	children: ReactNode;
	className?: string;
	/** vertical centre of the arrows, e.g. over the posters instead of the captions */
	arrowTop?: string;
	iconSize?: "icon-sm" | "icon" | "icon-lg";
	iconClass?: string;
	step?: number;
}): ReactElement {
	const { t } = useTranslation();
	const scrollerRef = useRef<HTMLDivElement>(null);
	const [overflow, setOverflow] = useState({ left: false, right: false });
	useLayoutEffect(() => {
		const el = scrollerRef.current;
		if (!el) {
			return;
		}
		const update = () => setOverflow(measureOverflow(el));
		update();
		const observer = new ResizeObserver(update);
		observer.observe(el);
		if (el.firstElementChild) {
			observer.observe(el.firstElementChild);
		}
		el.addEventListener("scroll", update, { passive: true });
		return () => {
			observer.disconnect();
			el.removeEventListener("scroll", update);
		};
	}, []);
	// the wrapper centres it: the button's own press nudge (translate) would override a translate on the button
	const arrow = (side: "left" | "right") => (
		<div
			className={cn(
				"absolute z-20 -translate-y-1/2 transition-opacity duration-150",
				arrowTop,
				side === "left" ? "left-0" : "right-0",
				overflow[side] ? "opacity-100" : "pointer-events-none opacity-0",
			)}>
			<Button
				type='button'
				variant='ghost'
				size={iconSize}
				tabIndex={overflow[side] ? undefined : -1}
				aria-hidden={!overflow[side] || undefined}
				aria-label={side === "left" ? t("settings.nav.scrollLeft") : t("settings.nav.scrollRight")}
				className={iconClass}
				onClick={() => scrollerRef.current?.scrollBy({ left: side === "left" ? -step : step, behavior: "smooth" })}>
				{side === "left" ? <ChevronLeftIcon /> : <ChevronRightIcon />}
			</Button>
		</div>
	);
	return (
		<div className={cn("relative min-w-0", className)}>
			<ScrollArea gutter={false} className='h-auto [&_[data-slot=scroll-area-scrollbar]]:hidden' viewportRef={scrollerRef} viewportStyle={edgeMask(overflow)}>
				{children}
			</ScrollArea>
			{arrow("left")}
			{arrow("right")}
		</div>
	);
}

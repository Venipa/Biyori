"use client";

import { useEffect, useRef } from "react";

/** Pick 5A: drives the red margin thread (CSS on #nd-toc) and a thin top thread below xl. */
export function ReadingThread() {
	const bar = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const toc = document.getElementById("nd-toc");
		const page = document.getElementById("nd-page");
		if (!page) return;
		let raf = 0;
		const update = () => {
			raf = 0;
			const r = page.getBoundingClientRect();
			const vh = window.innerHeight;
			const p = Math.min(1, Math.max(0, (vh * 0.45 - r.top) / Math.max(1, r.height - vh * 0.1)));
			toc?.style.setProperty("--thread", p.toFixed(4));
			if (bar.current) bar.current.style.transform = `scaleX(${p.toFixed(4)})`;
		};
		const onScroll = () => {
			if (!raf) raf = requestAnimationFrame(update);
		};
		update();
		window.addEventListener("scroll", onScroll, { passive: true });
		window.addEventListener("resize", onScroll);
		return () => {
			window.removeEventListener("scroll", onScroll);
			window.removeEventListener("resize", onScroll);
			cancelAnimationFrame(raf);
		};
	}, []);

	return <div ref={bar} aria-hidden className='fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-shu xl:hidden' style={{ transform: "scaleX(0)" }} />;
}

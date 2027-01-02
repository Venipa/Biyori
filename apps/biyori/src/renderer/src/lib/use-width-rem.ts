import { useCallback, useState } from "react";

/** Width of an element in rem, so a layout picked from it follows the font size too. 0 until measured, which is before the first paint. */
export function useWidthRem(): [(element: HTMLElement | null) => (() => void) | undefined, number] {
	const [width, setWidth] = useState(0);
	const ref = useCallback((element: HTMLElement | null) => {
		if (!element) {
			return;
		}
		const update = () => setWidth(element.clientWidth / Number.parseFloat(getComputedStyle(document.documentElement).fontSize));
		update();
		const observer = new ResizeObserver(update);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	return [ref, width];
}

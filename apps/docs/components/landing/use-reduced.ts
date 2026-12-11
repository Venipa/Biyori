import { useEffect, useState } from "react";

/** Reduced-motion flag that is false during SSR and the first client render, so hydration always matches. */
export function useReducedAfterMount(): boolean {
	const [reduced, setReduced] = useState(false);
	useEffect(() => setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches), []);
	return reduced;
}

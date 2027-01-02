import { useEffect, useState } from "react";

/** The current time, updated every minute: an open page moves on to the next day and to episodes that have aired. */
export function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

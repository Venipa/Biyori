import type { PlaybackSection } from "@/lib/playback-sections";
import { cn } from "@/mainview/lib/utils";

/** Playback position of a connected player, with an amber mark where the list updates (percent rule) and the opening and ending in blue. */
export function PlaybackBar({
	position,
	duration,
	mark,
	sections = [],
	stopped,
	className,
}: {
	position: number;
	duration: number;
	mark: number | null;
	sections?: readonly PlaybackSection[];
	/** player closed: the last position, greyed */
	stopped?: boolean;
	/** height and spacing differ between Now playing and the sidebar */
	className?: string;
}) {
	const share = Math.min(100, (position / duration) * 100);
	return (
		<span aria-hidden className={cn("relative block w-full rounded-full bg-foreground/12", className)}>
			{sections.map(({ kind, start, end }) => (
				<span
					key={kind}
					className='absolute inset-y-0 rounded-full bg-sky-400'
					style={{ left: `${(start / duration) * 100}%`, width: `${((Math.min(end, duration) - start) / duration) * 100}%` }}
				/>
			))}
			<span className={cn("absolute inset-y-0 left-0 rounded-full", stopped ? "bg-muted-foreground" : "bg-primary")} style={{ width: `${share}%` }} />
			{mark != null ? <span className='absolute -top-1 -bottom-1 w-0.5 bg-amber-300' style={{ left: `${mark}%` }} /> : null}
		</span>
	);
}

/** 586 -> "9:46", 3725 -> "1:02:05" */
export function clock(seconds: number): string {
	const total = Math.max(0, Math.floor(seconds));
	const parts = [Math.floor(total / 3600), Math.floor((total % 3600) / 60), total % 60];
	const [h, m, s] = parts;
	return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

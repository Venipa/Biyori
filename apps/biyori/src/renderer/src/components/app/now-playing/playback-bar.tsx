import { cn } from "@/mainview/lib/utils";

/** Playback position of a connected player, with an amber mark where the list updates (percent rule). */
export function PlaybackBar({
	position,
	duration,
	mark,
	stopped,
	className,
}: {
	position: number;
	duration: number;
	mark: number | null;
	/** player closed: the last position, greyed */
	stopped?: boolean;
	/** height and spacing differ between Now playing and the sidebar */
	className?: string;
}) {
	const share = Math.min(100, (position / duration) * 100);
	return (
		<span aria-hidden className={cn("relative block w-full rounded-full bg-foreground/12", className)}>
			<span className={cn("absolute inset-y-0 left-0 rounded-full", stopped ? "bg-muted-foreground" : "bg-primary")} style={{ width: `${share}%` }} />
			{mark != null ? <span className='absolute -top-1 -bottom-1 w-0.5 bg-amber-300' style={{ left: `${mark}%` }} /> : null}
		</span>
	);
}

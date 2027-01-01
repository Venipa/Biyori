import { useTranslation } from "@biyori/translations/react";
import { format, isSameDay } from "date-fns";
import { PlayIcon } from "lucide-react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { EpisodeMark, EpisodeMenu, episodeKey, episodeText, STATE_COLOR, useOpenShow } from "@/mainview/components/app/calendar/parts";
import { type CalendarEpisode, dayKey, plannerCells } from "@/mainview/lib/airing-calendar";
import { titleWhenCut } from "@/mainview/lib/cut-title";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

/**
 * Which day gets the tall column on the right when the week is two rows of three days: 7 is the last day of the week, 4 the middle one.
 * Counted in display order, so with weeks starting on Monday 7 is Sunday and 4 Thursday.
 */
const TALL_DAY: 4 | 7 = 7;

/** Page widths (rem) below which seven columns, and then four, no longer fit. */
const SEVEN_COLUMNS = 67;
const PLANNER = 44.5;

type WeekLayout = "columns" | "planner" | "list";

const weekLayout = (width: number): WeekLayout => (width >= SEVEN_COLUMNS ? "columns" : width >= PLANNER ? "planner" : "list");

const GRID: Record<WeekLayout, string> = {
	columns: "grid-cols-7 min-h-105",
	planner: "grid-cols-4 grid-rows-[minmax(12rem,auto)_minmax(12rem,1fr)]",
	list: "grid-cols-1",
};

/** Lines between the days: one on the left unless it starts a row, one on top from the second row on. */
function cellBorders(layout: WeekLayout, index: number, cell: { gridColumn: number; gridRow: string }): string {
	switch (layout) {
		case "columns":
			return index > 0 ? "border-l" : "";
		case "planner":
			return cn(cell.gridColumn > 1 && "border-l", cell.gridRow === "2" && "border-t");
		case "list":
			return index > 0 ? "border-t" : "";
	}
}

export function WeekGrid({ days, byDay, now, width }: { days: Date[]; byDay: ReadonlyMap<string, CalendarEpisode[]>; now: number; width: number }) {
	const layout = weekLayout(width);
	const cells = plannerCells(TALL_DAY);
	return (
		<div className={cn("grid overflow-hidden rounded-lg border", GRID[layout])}>
			{days.map((date, index) => {
				const episodes = byDay.get(dayKey(date)) ?? [];
				const today = isSameDay(date, now);
				return (
					<section
						key={dayKey(date)}
						aria-label={format(date, "EEEE d MMMM")}
						style={layout === "planner" ? cells[index] : undefined}
						className={cn(
							"min-w-0",
							cellBorders(layout, index, cells[index]),
							today && "bg-muted/40",
							layout === "list" && "grid grid-cols-[4.75rem_minmax(0,1fr)] py-1.5 pr-1.5",
						)}>
						<h2 className={cn("px-1.5 text-[0.8125rem] font-medium", !today && "text-muted-foreground", layout === "list" ? "py-1.5" : "border-b py-2")}>
							{format(date, "EEE d")}
						</h2>
						<ul className={cn("grid gap-1.5", layout === "list" ? "grid-cols-2" : "p-1.5")}>
							{episodes.map((item) => (
								<WeekCard key={episodeKey(item)} item={item} />
							))}
						</ul>
					</section>
				);
			})}
		</div>
	);
}

/** The poster plays an episode that is in the library; everything else opens the title. */
function WeekCard({ item }: { item: CalendarEpisode }) {
	const { t } = useTranslation();
	const open = useOpenShow();
	const play = trpc.library.playEpisode.useMutation();
	const { show, episode, airsAt, state, mark } = item;
	const cover = <AnimeCover id={show.id} coverUrl={show.coverUrl ?? undefined} alt='' className='size-full rounded-sm' instant />;
	const coverClass = "relative block aspect-2/3 w-9.5 shrink-0 overflow-hidden rounded-sm bg-muted";
	return (
		<li className='min-w-0'>
			<EpisodeMenu
				item={item}
				render={
					<div
						className={cn(
							"relative flex min-h-17.5 items-center gap-2 rounded border-l-3 bg-card py-1.5 pr-2 pl-1.5 hover:bg-muted has-[[data-open]:focus-visible]:bg-muted",
							state === "watched" && "text-muted-foreground",
						)}
						style={{ borderLeftColor: STATE_COLOR[state] }}>
						{state === "library" ? (
							<button
								type='button'
								className={cn(coverClass, "group/play z-10 outline-none focus-visible:ring-2 focus-visible:ring-ring")}
								disabled={play.isPending}
								aria-label={t("nowPlaying.playTitleEpisode", { title: show.title, episode })}
								title={t("nowPlaying.playEpisode", { episode })}
								onClick={() => void play.mutateAsync({ animeId: show.id, episode })}>
								{cover}
								{/* the mouse goes through it, so the button's title shows */}
								<span className='pointer-events-none absolute inset-0 grid place-items-center bg-black/60 text-white opacity-0 group-hover/play:opacity-100 group-focus-visible/play:opacity-100'>
									<PlayIcon aria-hidden className='size-4 fill-current' />
								</span>
							</button>
						) : (
							<span className={cn(coverClass, state === "watched" && "opacity-45")}>{cover}</span>
						)}
						{/* the button's ::after covers the card, so the whole card except the poster's play button opens the title */}
						<button data-open type='button' className='min-w-0 flex-1 text-left outline-none after:absolute after:inset-0 after:rounded' onClick={() => open(item)}>
							<span className='relative z-10 line-clamp-2 text-[0.8125rem] leading-tight wrap-anywhere' onMouseEnter={titleWhenCut}>
								{show.title}
							</span>
							<span className='flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums'>
								{episodeText(item)}
								<EpisodeMark mark={mark} dimmed={state === "watched"} className='relative z-10' />
							</span>
							<span className='block text-xs text-muted-foreground tabular-nums'>{format(airsAt, "HH:mm")}</span>
						</button>
					</div>
				}
			/>
		</li>
	);
}

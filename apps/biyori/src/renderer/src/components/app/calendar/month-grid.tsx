import { useTranslation } from "@biyori/translations/react";
import { format, isSameDay, isSameMonth } from "date-fns";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { EpisodeMark, EpisodeMenu, episodeKey, episodeText, STATE_COLOR, useOpenShow } from "@/mainview/components/app/calendar/parts";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { type CalendarEpisode, dayKey } from "@/mainview/lib/airing-calendar";
import { cn } from "@/mainview/lib/utils";

const PER_DAY = 4;
/** Page width (rem) below which the times make room for the titles. */
const WITH_TIMES = 53;

export function MonthGrid({
	days,
	month,
	byDay,
	now,
	width,
	onOpenDay,
}: {
	days: Date[];
	month: Date;
	byDay: ReadonlyMap<string, CalendarEpisode[]>;
	now: number;
	width: number;
	onOpenDay: (day: Date) => void;
}) {
	const { t } = useTranslation();
	return (
		<div className='grid grid-cols-7 overflow-hidden rounded-lg border'>
			{days.slice(0, 7).map((date, index) => (
				<div key={date.getDay()} className={cn("px-2 py-1.5 text-xs text-muted-foreground", index > 0 && "border-l")}>
					{format(date, "EEE")}
				</div>
			))}
			{days.map((date, index) => {
				const episodes = byDay.get(dayKey(date)) ?? [];
				const today = isSameDay(date, now);
				return (
					<section
						key={dayKey(date)}
						aria-label={format(date, "EEEE d MMMM")}
						className={cn("min-h-35 min-w-0 border-t p-2", index % 7 > 0 && "border-l", today && "bg-muted/40", !isSameMonth(date, month) && "*:opacity-45")}>
						<h2 className={cn("mb-1 text-xs", today ? "font-semibold" : "text-muted-foreground")}>{format(date, "d")}</h2>
						<ul>
							{episodes.slice(0, PER_DAY).map((item) => (
								<MonthEpisode key={episodeKey(item)} item={item} withTime={width >= WITH_TIMES} />
							))}
						</ul>
						{episodes.length > PER_DAY ? (
							<button type='button' className='mt-1 text-xs text-muted-foreground hover:text-foreground' onClick={() => onOpenDay(date)}>
								{t("calendar.more", { count: episodes.length - PER_DAY })}
							</button>
						) : null}
					</section>
				);
			})}
		</div>
	);
}

function StateDot({ item }: { item: CalendarEpisode }) {
	return <span aria-hidden className='size-2 shrink-0 rounded-full' style={{ background: STATE_COLOR[item.state] }} />;
}

/** One line with a card on hover: most titles are cut off here, and there is no room for the episode number. */
function MonthEpisode({ item, withTime }: { item: CalendarEpisode; withTime: boolean }) {
	const { t } = useTranslation();
	const open = useOpenShow();
	const { show, airsAt, state, mark } = item;
	return (
		<li>
			<Tooltip>
				<EpisodeMenu
					item={item}
					render={
						<TooltipTrigger
							delay={250}
							className={cn(
								"-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded px-1 py-0.5 text-left text-xs outline-none hover:bg-muted focus-visible:bg-muted",
								state === "watched" && "text-muted-foreground",
							)}
							onClick={() => open(item)}>
							<StateDot item={item} />
							<span className='min-w-0 flex-1 truncate'>{show.title}</span>
							<EpisodeMark mark={mark} dimmed={state === "watched"} hint={false} />
							{withTime ? <span className='text-muted-foreground tabular-nums'>{format(airsAt, "HH:mm")}</span> : null}
						</TooltipTrigger>
					}
				/>
				<TooltipContent side='bottom' align='start' className='w-72 items-start gap-3 p-2.5'>
					<AnimeCover id={show.id} coverUrl={show.coverUrl ?? undefined} alt='' className='aspect-2/3 w-14 shrink-0 overflow-hidden rounded-sm bg-muted' />
					<span className='flex min-w-0 flex-col gap-0.5 text-muted-foreground tabular-nums'>
						<span className='text-sm leading-tight font-medium text-foreground'>{show.title}</span>
						<span>{[episodeText(item, true), mark ? t(`calendar.${mark}`) : null].filter(Boolean).join(" · ")}</span>
						<span>{t("calendar.airsAt", { date: format(airsAt, "EEE d MMM"), time: format(airsAt, "HH:mm") })}</span>
						<span className='flex items-center gap-1.5'>
							<StateDot item={item} />
							{t(`calendar.${state}`)}
						</span>
					</span>
				</TooltipContent>
			</Tooltip>
		</li>
	);
}

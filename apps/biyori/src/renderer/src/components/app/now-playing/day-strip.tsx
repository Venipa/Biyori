import { useTranslation } from "@biyori/translations/react";
import { Link } from "@tanstack/react-router";
import { format, isSameDay } from "date-fns";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { IdleItemContextMenu } from "@/mainview/components/app/now-playing/item-menu";
import { continueFromShow } from "@/mainview/components/app/now-playing/utils";
import { type CalendarEpisode, dayKey, episodeRange } from "@/mainview/lib/airing-calendar";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { titleWhenCut } from "@/mainview/lib/cut-title";
import { cn } from "@/mainview/lib/utils";

const PER_DAY = 3;

/** The coming days side by side, today first. With a whole week shown, days without an episode give their room to the others. */
export function DayStrip({ days, now }: { days: { date: Date; episodes: CalendarEpisode[] }[]; now: number }) {
	const { t } = useTranslation();
	const dayLabel = (date: Date, index: number) => (index === 0 ? t("calendar.today") : index === 1 ? t("calendar.tomorrow") : format(date, "EEE d MMM"));
	return (
		<div className='grid' style={{ gridTemplateColumns: days.map((day) => (day.episodes.length > 0 || days.length < 7 ? "minmax(0, 1fr)" : "5.25rem")).join(" ") }}>
			{days.map(({ date, episodes }, index) => {
				const today = isSameDay(date, now);
				return (
					<section
						key={dayKey(date)}
						className={cn("min-w-0 px-3 pt-1 pb-2", today ? "rounded-md bg-muted/40" : index > 1 && "border-l", !today && episodes.length === 0 && "px-2")}>
						<h3 className={cn("mb-2 text-xs", today ? "font-medium" : "text-muted-foreground")}>{dayLabel(date, index)}</h3>
						<ul className='flex flex-col'>
							{episodes.slice(0, PER_DAY).map((item) => (
								<StripEpisode key={`${item.show.id}-${item.episode}`} item={item} now={now} />
							))}
						</ul>
						{episodes.length > PER_DAY ? (
							<Link to='/app/calendar' search={{ date: dayKey(date), view: "week" }} className='mt-1.5 block text-xs text-muted-foreground hover:text-foreground'>
								{t("calendar.more", { count: episodes.length - PER_DAY })}
							</Link>
						) : null}
					</section>
				);
			})}
		</div>
	);
}

function StripEpisode({ item, now }: { item: CalendarEpisode; now: number }) {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	const { show, airsAt } = item;
	return (
		<li>
			<IdleItemContextMenu
				item={continueFromShow(show)}
				playNextEnabled={show.libraryEpisodes?.includes(show.episodesWatched + 1) ?? false}
				render={
					<button
						type='button'
						className='-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2.5 rounded-md px-1 py-1.5 text-left outline-none hover:bg-muted focus-visible:bg-muted'
						onClick={() => animeInfo.open({ id: show.id, infoTab: "main", title: show.title, coverUrl: show.coverUrl ?? undefined })}>
						<AnimeCover id={show.id} coverUrl={show.coverUrl ?? undefined} alt='' className='aspect-2/3 w-9 shrink-0 overflow-hidden rounded-sm bg-muted' instant />
						<span className='min-w-0'>
							<span className='line-clamp-2 text-[0.8125rem] leading-tight wrap-anywhere' onMouseEnter={titleWhenCut}>
								{show.title}
							</span>
							<span className='block text-xs text-muted-foreground tabular-nums'>
								{t("calendar.shortEpisode", { when: airsAt.getTime() <= now ? t("calendar.aired") : format(airsAt, "HH:mm"), episode: episodeRange(item) })}
							</span>
						</span>
					</button>
				}
			/>
		</li>
	);
}

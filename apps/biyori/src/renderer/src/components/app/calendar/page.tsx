import { useTranslation } from "@biyori/translations/react";
import { Navigate, useNavigate, useSearch } from "@tanstack/react-router";
import { addDays, format, parseISO } from "date-fns";
import { ChevronLeftIcon, ChevronRightIcon, CirclePlayIcon, FlagIcon } from "lucide-react";
import { useEffect } from "react";
import { z } from "zod";
import { keepCovers } from "@/mainview/components/app/anime/cover";
import { MonthGrid } from "@/mainview/components/app/calendar/month-grid";
import { STATE_COLOR } from "@/mainview/components/app/calendar/parts";
import { WeekGrid } from "@/mainview/components/app/calendar/week-grid";
import { CategoryNav } from "@/mainview/components/app/shared/category-nav";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Spinner } from "@/mainview/components/ui/spinner";
import { type CalendarFilter, dayKey, daysFrom, type EpisodeState, episodesByDay, monthDays, shiftPeriod, weekStart } from "@/mainview/lib/airing-calendar";
import { useAiring } from "@/mainview/lib/use-airing";
import { useNow } from "@/mainview/lib/use-now";
import { useStoredState } from "@/mainview/lib/use-stored-state";
import { useWidthRem } from "@/mainview/lib/use-width-rem";
import { trpc } from "@/mainview/trpc";

export const calendarViewSchema = z.enum(["week", "month"]);
const filterSchema = z.enum(["all", "watching", "planned"]) satisfies z.ZodType<CalendarFilter>;
const STATES: readonly EpisodeState[] = ["library", "missing", "upcoming", "watched"];

/** "28 Dec – 3 Jan"; the year only when it is not this one. */
function weekTitle(first: Date, now: number): string {
	const last = addDays(first, 6);
	return `${format(first, "d MMM")} – ${format(last, last.getFullYear() === new Date(now).getFullYear() ? "d MMM" : "d MMM yyyy")}`;
}

export function CalendarPage() {
	const { t } = useTranslation();
	const service = trpc.account.status.useQuery().data?.service;
	const settings = trpc.settings.get.useQuery().data;
	const shows = trpc.anime.listed.useQuery().data ?? [];
	const search = useSearch({ from: "/app/calendar" });
	const navigate = useNavigate();
	const now = useNow();
	const [storedView, setStoredView] = useStoredState(localStorage, "calendar.view", calendarViewSchema, "week");
	const [filter, setFilter] = useStoredState(sessionStorage, "calendar.filter", filterSchema, "all");
	const [ref, width] = useWidthRem();
	const view = search.view ?? storedView;
	const date = search.date ? parseISO(search.date) : new Date(now);
	const firstDay = settings?.firstDayOfWeek ?? "monday";
	const days = view === "week" ? daysFrom(weekStart(date, firstDay), 7) : monthDays(date, firstDay);
	const { airing, loading, failed, retry } = useAiring({ from: days[0], to: addDays(days[days.length - 1], 1) }, shows, service === "anilist" && settings != null);

	const byDay = episodesByDay(airing, shows, now, filter);
	// the posters of this week and the ones on both sides; the month view has none
	const near = view === "week" ? daysFrom(addDays(days[0], -7), 21).flatMap((day) => (byDay.get(dayKey(day)) ?? []).map((item) => item.show)) : [];
	useEffect(() => keepCovers(near));

	// MAL and Kitsu publish no exact air times
	if (service && service !== "anilist") {
		return <Navigate to='/app/now-playing' replace />;
	}

	const show = (next: { date?: Date; view?: z.infer<typeof calendarViewSchema> }) => {
		void navigate({ to: "/app/calendar", search: { date: next.date ? dayKey(next.date) : undefined, view: next.view }, replace: true });
	};
	const move = (step: number) => show({ date: shiftPeriod(date, view, step), view: search.view });
	return (
		<ScrollArea gutter={false} className='h-full' viewportClassName='px-6 pb-8'>
			<div ref={ref} className='flex w-full flex-col gap-4 pt-5'>
				<header className='grid grid-cols-[1fr_auto_1fr] items-center gap-4'>
					<div className='flex items-center gap-2'>
						<div className='flex rounded-lg border'>
							<Button type='button' variant='ghost' size='icon-sm' aria-label={view === "week" ? t("calendar.previousWeek") : t("calendar.previousMonth")} onClick={() => move(-1)}>
								<ChevronLeftIcon />
							</Button>
							<Button type='button' variant='ghost' size='icon-sm' aria-label={view === "week" ? t("calendar.nextWeek") : t("calendar.nextMonth")} onClick={() => move(1)}>
								<ChevronRightIcon />
							</Button>
						</div>
						<Button type='button' variant='outline' size='sm' onClick={() => show({ view: search.view })}>
							{t("calendar.today")}
						</Button>
						{loading ? <Spinner /> : null}
					</div>
					<h1 className='text-xl font-semibold tabular-nums' aria-live='polite'>
						{view === "week" ? weekTitle(days[0], now) : format(date, "MMMM yyyy")}
					</h1>
					<div className='flex justify-end'>
						<Segments
							id='calendar-view'
							label={t("calendar.view")}
							value={view}
							items={calendarViewSchema.options.map((id) => ({ id, label: t(`calendar.${id}`) }))}
							onChange={(id) => {
								setStoredView(calendarViewSchema.parse(id));
								show({ date: search.date ? date : undefined });
							}}
						/>
					</div>
				</header>
				<div className='flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5'>
					<ul className='flex flex-wrap gap-x-4.5 gap-y-1.5 text-xs text-muted-foreground'>
						{STATES.map((state) => (
							<li key={state} className='flex items-center gap-1.5'>
								<span aria-hidden className='size-2 rounded-full' style={{ background: STATE_COLOR[state] }} />
								{t(`calendar.${state}`)}
							</li>
						))}
						{/* the flag has more empty space around it than the circle; -mx evens out the gaps */}
						<li className='flex items-center gap-1.5 border-l pl-4.5'>
							<CirclePlayIcon aria-hidden className='size-3.5 text-foreground' />
							{t("calendar.premiere")}
						</li>
						<li className='flex items-center gap-1.5'>
							<FlagIcon aria-hidden className='-mx-0.5 size-3.5 text-foreground' />
							{t("calendar.finale")}
						</li>
					</ul>
					<Segments
						id='calendar-filter'
						label={t("calendar.filter")}
						value={filter}
						items={filterSchema.options.map((id) => ({ id, label: t(`calendar.${id}`) }))}
						onChange={(id) => setFilter(filterSchema.parse(id))}
					/>
				</div>
				{failed ? (
					<p role='status' className='flex flex-wrap items-center gap-3 text-sm text-muted-foreground'>
						{t("calendar.couldNotLoad")}
						<Button type='button' variant='outline' size='sm' onClick={retry}>
							{t("calendar.retry")}
						</Button>
					</p>
				) : null}
				{view === "week" ? (
					<WeekGrid days={days} byDay={byDay} now={now} width={width} />
				) : (
					<MonthGrid days={days} month={date} byDay={byDay} now={now} width={width} onOpenDay={(day) => show({ date: day, view: "week" })} />
				)}
			</div>
		</ScrollArea>
	);
}

function Segments({
	id,
	label,
	value,
	items,
	onChange,
}: {
	id: string;
	label: string;
	value: string;
	items: readonly { id: string; label: string }[];
	onChange: (id: string) => void;
}) {
	return (
		<div className='rounded-lg border p-0.5'>
			<CategoryNav items={items} value={value} onValueChange={onChange} aria-label={label} layoutId={id} arrows={false} compact />
		</div>
	);
}

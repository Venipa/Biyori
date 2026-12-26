import { t, useTranslation } from "@biyori/translations/react";
import { Link } from "@tanstack/react-router";
import type { inferRouterOutputs } from "@trpc/server";
import { SparklesIcon } from "lucide-react";
import { type CSSProperties, type ReactElement, type ReactNode, useState } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatBytes } from "@/lib/format-bytes";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { FAN_KINDS, FanInsightCard } from "@/mainview/components/app/recap/recap-card";
import { ChevronScroller } from "@/mainview/components/app/shared/chevron-scroller";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { type AccountService, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/mainview/components/ui/popover";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/mainview/components/ui/select";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { airingStatusLabel } from "@/mainview/lib/anime-airing-notice";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { animeTypeLabel, genreLabel } from "@/mainview/lib/anime-list-filter";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";

type StatisticsData = inferRouterOutputs<AppRouter>["statistics"]["summary"];
type StatisticsActivity = StatisticsData["activity"];
type StatisticsTopRated = StatisticsData["topRated"][number];
type StatisticsDay = StatisticsActivity["days"][number];

function displayStatLabel(label: string): string {
	switch (label) {
		case "Currently watching":
		case "Completed":
		case "On hold":
		case "Dropped":
		case "Plan to watch":
			return listStatusLabel(label);
		case "Currently airing":
		case "Finished airing":
		case "Finished":
		case "Not yet released":
		case "Cancelled":
		case "Hiatus":
			return airingStatusLabel(label);
		case "TV":
		case "TV short":
		case "Movie":
		case "OVA":
		case "ONA":
			return animeTypeLabel(label);
		default:
			return genreLabel(label);
	}
}

// colour follows the status, never its rank (validated: dataviz validate_palette, light + dark)
const STATUS_ORDER = ["Currently watching", "Completed", "On hold", "Dropped", "Plan to watch"] as const;
const STATUS_VAR: Record<string, string> = Object.fromEntries(STATUS_ORDER.map((status, index) => [status, `var(--stat-${index + 1})`]));
const HEAT_VARS = ["var(--muted)", "var(--heat-1)", "var(--heat-2)", "var(--heat-3)", "var(--heat-4)"] as const;

type StatBar = {
	label: string;
	count: number;
	ratio: number;
	total?: number;
	id?: number;
	coverUrl?: string;
};

/** Renders **bold** parts of a translated sentence. */
function emphasize(text: string): ReactNode[] {
	return text.split("**").map((part, index) =>
		index % 2 === 1 ? (
			<b key={part} className='font-semibold text-foreground'>
				{part}
			</b>
		) : (
			part
		),
	);
}

function formatDuration(minutes: number): string {
	if (minutes <= 0) {
		return t("common.none");
	}
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const remainingMinutes = Math.floor(minutes % 60);
	return t("statistics.duration", { days, hours, minutes: remainingMinutes });
}

function formatUptime(seconds: number): string {
	const days = Math.floor(seconds / 86400);
	const hours = Math.floor((seconds % 86400) / 3600);
	const minutes = Math.floor((seconds % 3600) / 60);
	const remainingSeconds = seconds % 60;
	return t("statistics.uptimeValue", { days, hours, minutes, seconds: remainingSeconds });
}

function longDuration(minutes: number): string {
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	return days > 0 ? `${t("statistics.days", { count: days })} ${t("statistics.hours", { count: hours })}` : t("statistics.hours", { count: hours });
}

function Chapter({ title, sub, action, className, children }: { title: string; sub?: ReactNode; action?: ReactNode; className?: string; children: ReactNode }): ReactElement {
	return (
		<section className={`flex min-w-0 flex-col gap-3 ${className ?? ""}`}>
			<div className='flex items-end justify-between gap-4'>
				<div className='flex min-w-0 flex-col gap-0.5'>
					<h2 className='text-sm font-semibold'>{title}</h2>
					{sub ? <p className='text-xs text-muted-foreground tabular-nums'>{sub}</p> : null}
				</div>
				{action}
			</div>
			<PanelBoundary>{children}</PanelBoundary>
		</section>
	);
}

function StatusBar({ items }: { items: StatBar[] }): ReactElement {
	const { t } = useTranslation();
	const total = items.reduce((sum, item) => sum + item.count, 0);
	const shown = items.filter((item) => item.count > 0);
	if (total <= 0) {
		return <p className='text-sm text-muted-foreground'>{t("statistics.noListStatuses")}</p>;
	}
	const share = (count: number) => Math.round((count / total) * 100);
	return (
		<div className='flex flex-col gap-2.5'>
			<div
				className='flex h-4 w-full gap-0.5'
				role='img'
				aria-label={shown.map((item) => t("statistics.pieSlice", { label: displayStatLabel(item.label), count: item.count })).join(", ")}>
				{shown.map((item) => (
					<Tooltip key={item.label}>
						<TooltipTrigger
							render={<span />}
							className='h-full min-w-1 first:rounded-l-sm last:rounded-r-sm hover:brightness-110'
							style={{ width: `${(item.count / total) * 100}%`, background: STATUS_VAR[item.label] ?? "var(--muted-foreground)" }}
						/>
						<TooltipContent>
							{displayStatLabel(item.label)}: {item.count} ({share(item.count)}%)
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<ul className='flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground'>
				{shown.map((item) => (
					<li key={item.label} className='flex items-center gap-1.5'>
						<span className='size-2 rounded-[2px]' style={{ background: STATUS_VAR[item.label] ?? "var(--muted-foreground)" }} />
						{displayStatLabel(item.label)}
						<span className='font-semibold text-foreground tabular-nums'>{item.count}</span>
						<span className='tabular-nums'>{share(item.count)}%</span>
					</li>
				))}
			</ul>
		</div>
	);
}

function ScoreHistogram({ buckets, mean }: { buckets: { score: number; count: number; ratio: number }[]; mean: number }): ReactElement {
	const { t } = useTranslation();
	const first = buckets[0]?.score ?? 0;
	const last = buckets.at(-1)?.score ?? 0;
	// mean sits between column centres; buckets are evenly spaced scores
	const step = first === last ? 0 : (first - mean) / (first - last);
	const meanLeft = buckets.length > 1 && mean > 0 && step >= 0 && step <= 1 ? ((step * (buckets.length - 1) + 0.5) / buckets.length) * 100 : null;
	return (
		<div className='relative flex min-h-40 flex-1 items-end gap-1.5 pt-5'>
			{buckets.map((bucket) => (
				<div key={bucket.score} className='flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1'>
					<span className='text-[0.625rem] tabular-nums text-muted-foreground'>{bucket.count > 0 ? bucket.count : ""}</span>
					<div
						role='img'
						title={t("statistics.scoreBucket", { score: bucket.score, count: bucket.count })}
						aria-label={t("statistics.scoreBucket", { score: bucket.score, count: bucket.count })}
						className={`w-full rounded-t-sm ${bucket.count > 0 ? "bg-(--stat-bar) hover:brightness-110" : "bg-muted"}`}
						style={{ height: `${Math.max(bucket.ratio * 100, 3)}%` }}
					/>
					<span className='text-xs tabular-nums text-muted-foreground'>{bucket.score}</span>
				</div>
			))}
			{meanLeft === null ? null : (
				<div className='pointer-events-none absolute top-0 bottom-5 border-l border-dashed border-foreground/45' style={{ left: `${meanLeft}%` }}>
					<span className='absolute top-0 left-1 text-[0.625rem] whitespace-nowrap'>{t("statistics.meanMark", { value: mean.toFixed(2) })}</span>
				</div>
			)}
		</div>
	);
}

const COLLAPSED_ROWS = 5;

function BarList({ items, value }: { items?: StatBar[] | null; value?: (item: StatBar) => string }): ReactElement {
	const { t } = useTranslation();
	const [expanded, setExpanded] = useState(false);
	if (!items || items.length === 0) {
		return <p className='text-sm text-muted-foreground'>{t("common.none")}</p>;
	}
	const collapsible = items.length > COLLAPSED_ROWS;
	const shownItems = collapsible && !expanded ? items.slice(0, COLLAPSED_ROWS) : items;
	return (
		<div className='flex flex-col gap-1.5'>
			{shownItems.map((item) => {
				const label = displayStatLabel(item.label);
				const shown = value?.(item) ?? String(item.count);
				return (
					<div key={item.label} className='grid grid-cols-[minmax(0,8rem)_1fr_auto] items-center gap-3 text-sm'>
						<span className='truncate' title={label}>
							{label}
						</span>
						<div className='h-1.5 overflow-hidden rounded-full bg-muted'>
							<div
								role='img'
								aria-label={t("statistics.barValue", { label, value: shown })}
								className='h-full rounded-full bg-(--stat-bar)'
								style={{ width: `${item.ratio * 100}%` }}
							/>
						</div>
						<span className='min-w-10 text-right tabular-nums text-muted-foreground'>{shown}</span>
					</div>
				);
			})}
			{collapsible ? (
				<button
					type='button'
					className='mt-1 self-start text-xs text-muted-foreground hover:text-foreground focus-visible:text-foreground'
					aria-expanded={expanded}
					onClick={() => {
						setExpanded((current) => !current);
					}}>
					{expanded ? t("statistics.showLess") : t("statistics.showAll", { count: items.length })}
				</button>
			) : null}
		</div>
	);
}

type PosterItem = { id: number; title: string; coverUrl?: string | null; badge: string };

function PosterRow({ items }: { items: PosterItem[] }): ReactElement {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	if (items.length === 0) {
		return <p className='text-sm text-muted-foreground'>{t("common.none")}</p>;
	}
	return (
		<ChevronScroller className='w-full' arrowTop='top-[38%]'>
			<ol className='flex w-max gap-3'>
				{items.map((item) => (
					<li key={item.id} className='w-24 shrink-0'>
						<button
							type='button'
							className='group flex w-full flex-col gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
							title={item.title}
							onClick={() => {
								animeInfo.open({ id: item.id, infoTab: "main", title: item.title, coverUrl: item.coverUrl || undefined });
							}}>
							<AnimeCover
								id={item.id}
								coverUrl={item.coverUrl || undefined}
								alt=''
								className='aspect-2/3 w-full overflow-hidden rounded-md bg-muted transition-[filter] group-hover:brightness-110'
								lazy
							/>
							<span className='truncate text-xs font-medium'>{item.title}</span>
							<span className='text-xs text-muted-foreground tabular-nums'>{item.badge}</span>
						</button>
					</li>
				))}
			</ol>
		</ChevronScroller>
	);
}

function heatLevel(count: number, largest: number): number {
	return count <= 0 ? 0 : Math.min(4, Math.ceil((count / largest) * 4));
}

function DayPopover({ day, label, className, style }: { day: StatisticsDay; label: string; className: string; style: CSSProperties }): ReactElement {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				title={label}
				aria-label={label}
				// a transparent solid outline the states recolour; outline-none/-hidden set the style to none, so nothing drew
				className={`${className} outline-2 -outline-offset-1 outline-transparent outline-solid transition-[outline-color,scale] duration-100 hover:outline-foreground/60 focus-visible:outline-ring active:scale-90 data-popup-open:outline-foreground`}
				style={style}
			/>
			<PopoverContent side='right' align='center' sideOffset={8} className='w-64 p-0'>
				<div className='flex items-baseline justify-between gap-3 border-b px-3 py-2'>
					<span className='text-sm font-medium'>{new Date(`${day.date}T00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</span>
					<span className='text-xs text-muted-foreground tabular-nums'>{t("statistics.episodesCount", { count: day.count })}</span>
				</div>
				<ScrollArea gutter={false} className='h-auto max-h-64' viewportClassName='h-auto max-h-64'>
					<ul className='flex flex-col p-1'>
						{day.titles.map((item) => {
							const body = (
								<>
									<AnimeCover id={item.id ?? 0} coverUrl={item.coverUrl || undefined} alt='' className='aspect-2/3 w-6 shrink-0 overflow-hidden rounded-sm bg-muted' lazy />
									<span className='min-w-0 flex-1 truncate'>{item.title}</span>
									<span className='shrink-0 text-xs text-muted-foreground tabular-nums'>{t("statistics.episodesShort", { count: item.episodes })}</span>
								</>
							);
							const row = "flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm";
							const id = item.id;
							return (
								<li key={`${item.id ?? item.title}`}>
									{id === null ? (
										<div className={row}>{body}</div>
									) : (
										<button
											type='button'
											className={`${row} hover:bg-muted focus-visible:bg-muted outline-none`}
											onClick={() => {
												setOpen(false);
												animeInfo.open({ id, infoTab: "main", title: item.title, coverUrl: item.coverUrl || undefined });
											}}>
											{body}
										</button>
									)}
								</li>
							);
						})}
					</ul>
				</ScrollArea>
			</PopoverContent>
		</Popover>
	);
}

function CalendarHeatmap({ days, asTable }: { days: StatisticsDay[]; asTable: boolean }): ReactElement {
	const { t } = useTranslation();
	const largest = Math.max(1, ...days.map((day) => day.count));
	// Monday-first rows; the first column starts on the weekday of the first day
	const offset = days[0] ? (new Date(`${days[0].date}T00:00`).getDay() + 6) % 7 : 0;
	const label = (day: StatisticsDay) => t("statistics.dayValue", { date: new Date(`${day.date}T00:00`).toLocaleDateString(), count: day.count });
	const active = days.filter((day) => day.count > 0).toReversed();
	// fixed body height: switching chart and table never moves the page
	return (
		<div className='h-40'>
			{asTable ? (
				active.length === 0 ? (
					<p className='text-sm text-muted-foreground'>{t("common.none")}</p>
				) : (
					<ScrollArea gutter={false} className='h-full'>
						<table className='w-full text-sm'>
							<thead className='text-xs text-muted-foreground'>
								<tr>
									<th className='py-1 text-left font-normal'>{t("statistics.day")}</th>
									<th className='py-1 text-right font-normal'>{t("statistics.tileEpisodes")}</th>
								</tr>
							</thead>
							<tbody className='tabular-nums'>
								{active.map((day) => (
									<tr key={day.date} className='border-t'>
										<td className='py-1'>{new Date(`${day.date}T00:00`).toLocaleDateString()}</td>
										<td className='py-1 text-right'>{day.count}</td>
									</tr>
								))}
							</tbody>
						</table>
					</ScrollArea>
				)
			) : (
				<div className='flex flex-col gap-2'>
					{/* the grid fits its column (cells shrink), so no scroller; p-1 keeps the hover outline inside */}
					<div
						className='grid grid-flow-col grid-rows-7 p-1'
						style={{ gridTemplateColumns: `repeat(${Math.ceil((offset + days.length) / 7)}, minmax(0, 1fr))` }}
						role='group'
						aria-label={t("statistics.heatmapLabel", { count: days.reduce((sum, day) => sum + day.count, 0) })}>
						{days.map((day, index) => {
							const style = { backgroundColor: HEAT_VARS[heatLevel(day.count, largest)], gridRowStart: index === 0 ? offset + 1 : undefined };
							// the tile owns its whole cell (the old 3px gap is padding now) so hover starts at the cell edge; the colour stays clipped to the inner square
							const cell = "aspect-square w-full max-w-[calc(1rem+3px)] rounded-[4.5px] bg-clip-content p-[1.5px]";
							return day.count > 0 ? (
								<DayPopover key={day.date} day={day} label={label(day)} className={cell} style={style} />
							) : (
								<span key={day.date} title={label(day)} className={cell} style={style} />
							);
						})}
					</div>
					<div className='flex items-center gap-1 px-1 text-xs text-muted-foreground'>
						<span className='mr-1'>{t("statistics.less")}</span>
						{HEAT_VARS.map((color) => (
							<span key={color} className='size-3 rounded-[2px]' style={{ background: color }} />
						))}
						<span className='ml-1'>{t("statistics.more")}</span>
					</div>
				</div>
			)}
		</div>
	);
}

function AppFooter({ data }: { data: StatisticsData }): ReactElement {
	const { t } = useTranslation();
	const item = (count: number, label: string, size?: number) => (
		<span>
			<span className='font-semibold text-foreground tabular-nums'>{count.toLocaleString()}</span> {label}
			{size === undefined ? null : <span className='tabular-nums'> · {formatBytes(size)}</span>}
		</span>
	);
	return (
		<footer className='flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border px-4 py-3 text-xs text-muted-foreground'>
			<span className='font-semibold text-foreground'>{t("statistics.onThisPc")}</span>
			{item(data.episodeFileCount, t("statistics.footerFiles"), data.episodeFileSizeBytes)}
			{item(data.imageCount, t("statistics.footerImages"), data.imageSizeBytes)}
			{item(data.torrentCount, t("statistics.footerTorrents"), data.torrentSizeBytes)}
			{item(data.localAnimeCount, t("statistics.footerTitles"))}
			<span className='tabular-nums'>{t("statistics.footerDatabase", { size: formatBytes(data.databaseSizeBytes) })}</span>
			<Tooltip>
				<TooltipTrigger render={<span />} className='tabular-nums underline decoration-dotted underline-offset-2'>
					{t("statistics.footerUptime", {
						value: t("statistics.shortDuration", { days: Math.floor(data.uptimeSeconds / 86400), hours: Math.floor((data.uptimeSeconds % 86400) / 3600) }),
					})}
				</TooltipTrigger>
				<TooltipContent>
					<div className='flex flex-col gap-0.5 tabular-nums'>
						<span>{formatUptime(data.uptimeSeconds)}</span>
						<span>
							{t("statistics.connections")}{" "}
							{data.connectionsFailed > 0 ? t("statistics.connectionsFailed", { count: data.connectionCount, failed: data.connectionsFailed }) : data.connectionCount}
						</span>
					</div>
				</TooltipContent>
			</Tooltip>
		</footer>
	);
}

function StatisticsSkeleton(): ReactElement {
	return (
		<div className='flex flex-col gap-6'>
			<Skeleton className='h-4 w-32' />
			<Skeleton className='h-12 w-3/4 max-w-xl' />
			<Skeleton className='h-4 w-1/2' />
			<Skeleton className='h-4 w-full' />
			<div className='grid gap-8 lg:grid-cols-2'>
				<Skeleton className='h-48 rounded-lg' />
				<Skeleton className='h-48 rounded-lg' />
			</div>
		</div>
	);
}

export function StatisticsView(): ReactElement {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	const accountsQuery = trpc.account.list.useQuery();
	const accounts = accountsQuery.data ?? [];
	// null = follow the active account
	const [scope, setScope] = useState<"all" | AccountService | null>(null);
	const activeScope = scope ?? accounts.find((account) => account.active)?.service ?? "anilist";
	// "all accounts" wears the active service's brand
	const brandService = activeScope === "all" ? (accounts.find((account) => account.active)?.service ?? "anilist") : activeScope;
	const query = trpc.statistics.summary.useQuery({ scope: activeScope });
	const data = query.data;
	const [heatTable, setHeatTable] = useState(false);
	const coverage = data?.libraryCoverage ?? { have: 0, aired: 0, ratio: 0, byStatus: [] };
	const scored = data?.scoreDistribution.reduce((sum, bucket) => sum + bucket.count, 0) ?? 0;
	const rewatches = (data?.rewatchDistribution ?? []).filter((item): item is StatBar & { id: number } => item.id !== undefined);

	return (
		<div className='flex h-full min-h-0 flex-col'>
			<div className='flex h-10 shrink-0 items-center border-b bg-card px-4'>
				<span className='text-xs font-medium tracking-wide text-muted-foreground uppercase'>{t("statistics.kicker")}</span>
				<Button size='xs' variant='ghost' className='ml-auto' render={<Link to='/app/recap' search={{ play: true }} />}>
					<SparklesIcon data-icon='inline-start' />
					{t("recap.open")}
				</Button>
				{accounts.length > 1 ? (
					<Select
						value={activeScope}
						items={{
							all: t("statistics.allAccounts"),
							...Object.fromEntries(accounts.map((account) => [account.service, `${account.username || serviceLabel(account.service)} · ${serviceLabel(account.service)}`])),
						}}
						onValueChange={(next) => {
							if (next === "all" || next === "anilist" || next === "myanimelist" || next === "kitsu") {
								setScope(next);
							}
						}}>
						<SelectTrigger size='sm' className='ml-2 w-56' aria-label={t("statistics.account")}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent align='end'>
							<SelectGroup>
								<SelectItem value='all'>{t("statistics.allAccounts")}</SelectItem>
								{accounts.map((account) => (
									<SelectItem key={account.service} value={account.service}>
										{account.username || serviceLabel(account.service)} · {serviceLabel(account.service)}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				) : null}
			</div>
			<ScrollArea gutter={false} className='min-h-0 flex-1' viewportClassName='px-8 py-7'>
				<div className='flex w-full max-w-6xl flex-col gap-10'>
					{query.isPending && !data ? (
						<StatisticsSkeleton />
					) : data ? (
						<>
							<header className='flex flex-col gap-3'>
								<h1 className='text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl' title={formatDuration(data.spentMinutes)}>
									{t("statistics.hero", { value: longDuration(data.spentMinutes) })}
								</h1>
								<p className='text-base text-muted-foreground'>
									{emphasize(t("statistics.lede", { titles: data.animeCount.toLocaleString(), episodes: data.episodeCount.toLocaleString() }))}
									{data.remainingMinutes > 0 ? <> {emphasize(t("statistics.ledeRemaining", { value: longDuration(data.remainingMinutes) }))}</> : null}
								</p>
								<div className='mt-2'>
									<StatusBar items={data.statusDistribution} />
								</div>
							</header>
							<div className='grid gap-10 lg:grid-cols-2'>
								<Chapter
									title={t("statistics.howYouScore")}
									sub={t("statistics.scoreSub", { mean: data.meanScore.toFixed(2), deviation: data.scoreDeviation.toFixed(2), count: scored })}>
									<ScoreHistogram buckets={data.scoreDistribution} mean={data.meanScore} />
								</Chapter>
								<Chapter title={t("statistics.whatYouWatch")}>
									<div className='flex flex-col gap-4'>
										<div className='flex flex-col gap-2'>
											<h3 className='text-xs text-muted-foreground'>{t("statistics.format")}</h3>
											<BarList items={data.typeDistribution} />
										</div>
										<div className='flex flex-col gap-2'>
											<h3 className='text-xs text-muted-foreground'>{t("statistics.topGenres")}</h3>
											<BarList items={data.genreDistribution} />
										</div>
									</div>
								</Chapter>
							</div>
							{FAN_KINDS.some((kind) => data.fan[kind] != null) ? (
								<Chapter title={t("fan.title")} sub={t("fan.allTime")}>
									<div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-3'>
										{FAN_KINDS.map((kind) => (
											<FanInsightCard key={kind} kind={kind} fan={data.fan} service={brandService} onOpen={({ id, title }) => animeInfo.open({ id, infoTab: "main", title })} />
										))}
									</div>
								</Chapter>
							) : null}
							<Chapter title={t("statistics.topRated")} sub={t("statistics.openHint")}>
								<PosterRow items={data.topRated.map((item: StatisticsTopRated) => ({ ...item, badge: `★ ${item.score}` }))} />
							</Chapter>
							{rewatches.length > 0 ? (
								<Chapter title={t("statistics.rewatches")}>
									<PosterRow items={rewatches.map((item) => ({ id: item.id, title: item.label, coverUrl: item.coverUrl, badge: `× ${item.count}` }))} />
								</Chapter>
							) : null}
							<div className='grid gap-10 lg:grid-cols-[minmax(0,28.5rem)_minmax(16rem,1fr)]'>
								<Chapter
									title={t("statistics.whenYouWatch")}
									sub={t("statistics.whenSub", { count: data.activity.lastSevenDays.episodes, weeks: data.activity.weeks.length })}
									action={
										<Button size='xs' variant='ghost' aria-pressed={heatTable} onClick={() => setHeatTable((current) => !current)}>
											{heatTable ? t("statistics.showChart") : t("statistics.showTable")}
										</Button>
									}>
									<CalendarHeatmap days={data.activity.days} asTable={heatTable} />
								</Chapter>
								<Chapter title={t("statistics.libraryCoverage")} sub={t("statistics.ofAired", { have: coverage.have, aired: coverage.aired })}>
									<span className='text-3xl font-semibold tabular-nums tracking-tight'>{Math.round(coverage.ratio * 100)}%</span>
									<BarList items={coverage.byStatus} value={(item) => `${item.count}/${item.total ?? 0}`} />
								</Chapter>
							</div>
							<AppFooter data={data} />
						</>
					) : null}
				</div>
			</ScrollArea>
		</div>
	);
}

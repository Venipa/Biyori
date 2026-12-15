import { useTranslation } from "@biyori/translations/react";
import type { inferRouterOutputs } from "@trpc/server";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { mediaImageUrl } from "@/lib/media-url";
import { type AccountService, ServiceLogo, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { genreLabel } from "@/mainview/lib/anime-list-filter";
import { cn } from "@/mainview/lib/utils";
import type { AppRouter } from "@/shared/app-router";

export type RecapData = NonNullable<inferRouterOutputs<AppRouter>["recap"]["get"]["recap"]>;
export type RecapKind = RecapData["cards"][number];
export type RecapFormat = "story" | "post";

/** Service brand (pick 4A): its colours and mark on every card. */
const BRAND: Record<AccountService, { background: string; tint: string; accent: string }> = {
	anilist: {
		background: "linear-gradient(165deg, #0b1622 0%, #152232 55%, #0b1622 100%)",
		tint: "linear-gradient(180deg, rgb(11 22 34 / 0.55) 0%, rgb(21 34 50 / 0.72) 45%, rgb(11 22 34 / 0.94) 100%)",
		accent: "#02a9ff",
	},
	myanimelist: {
		background: "linear-gradient(165deg, #0d1526 0%, #1c2d55 55%, #0d1526 100%)",
		tint: "linear-gradient(180deg, rgb(13 21 38 / 0.55) 0%, rgb(28 45 85 / 0.72) 45%, rgb(13 21 38 / 0.94) 100%)",
		accent: "#7f9ce6",
	},
	kitsu: {
		background: "linear-gradient(165deg, #1b1320 0%, #3a2438 55%, #1b1320 100%)",
		tint: "linear-gradient(180deg, rgb(27 19 32 / 0.55) 0%, rgb(58 36 56 / 0.72) 45%, rgb(27 19 32 / 0.94) 100%)",
		accent: "#f75239",
	},
};

function monthName(language: string, month: number, style: "long" | "short" | "narrow" = "long"): string {
	return new Date(2000, month, 1).toLocaleString(language, { month: style });
}

function Cover({ id, coverUrl, className, style }: { id: number; coverUrl: string; className?: string; style?: CSSProperties }): ReactElement {
	// no cover url = adult title: a blank tile, never its artwork
	if (!coverUrl) {
		return <span aria-hidden className={cn("block aspect-2/3 shrink-0 rounded-[1.4cqw] bg-white/10", className)} style={style} />;
	}
	return (
		<img src={mediaImageUrl("cover", id, coverUrl || undefined)} alt='' className={cn("aspect-2/3 shrink-0 rounded-[1.4cqw] bg-white/10 object-cover", className)} style={style} />
	);
}

/** Up to five posters fanned out, the newest finish in the middle. */
function PosterFan({ posters, tall }: { posters: RecapData["posters"]; tall: boolean }): ReactElement {
	const middle = (posters.length - 1) / 2;
	return (
		<div aria-hidden className='relative min-h-0 flex-1'>
			{posters.map((title, index) => {
				const offset = index - middle;
				return (
					<Cover
						key={title.id}
						id={title.id}
						coverUrl={title.coverUrl}
						className={cn("absolute top-1/2 left-1/2 shadow-[0_2cqw_6cqw_rgb(0_0_0/0.55)] ring-1 ring-white/15", tall ? "w-[30cqw]" : "w-[21cqw]")}
						style={{
							transform: `translate(calc(-50% + ${offset * (tall ? 13 : 11)}cqw), calc(-50% + ${Math.abs(offset) * 2.5}cqw)) rotate(${offset * 5}deg)`,
							zIndex: Math.round(10 - Math.abs(offset) * 2),
						}}
					/>
				);
			})}
		</div>
	);
}

function Bars({
	items,
	accent,
	tall,
	format = (label) => label,
}: {
	items: Array<{ label: string; count: number }>;
	accent: string;
	tall: boolean;
	format?: (label: string) => string;
}): ReactElement {
	const largest = Math.max(1, ...items.map((item) => item.count));
	return (
		<ol className={cn("flex flex-col", tall ? "gap-[4.2cqw] text-[4.2cqw]" : "gap-[2.4cqw]")}>
			{items.map((item, index) => (
				<li key={item.label} className='flex flex-col gap-[1.2cqw]'>
					<span className='flex items-baseline justify-between gap-[3cqw]'>
						<span className={cn("truncate", index === 0 ? "font-semibold" : "text-white/85")}>{format(item.label)}</span>
						<b className='tabular-nums'>{item.count}</b>
					</span>
					<span className={cn("overflow-hidden rounded-full bg-white/10", tall ? "h-[2.2cqw]" : "h-[1.6cqw]")}>
						<span className='block h-full rounded-full' style={{ width: `${(item.count / largest) * 100}%`, background: index === 0 ? accent : "rgb(255 255 255 / 0.4)" }} />
					</span>
				</li>
			))}
		</ol>
	);
}

function Big({ value, unit, className }: { value: ReactNode; unit?: string; className?: string }): ReactElement {
	return (
		<p className={cn("text-[13cqw] font-bold tracking-tight tabular-nums wrap-break-word", className, "leading-[0.95]")}>
			{value}
			{unit ? <span className='ml-[2cqw] inline-block text-[4cqw] font-medium tracking-normal text-white/70'>{unit}</span> : null}
		</p>
	);
}

function Body({ recap, kind, accent, tall }: { recap: RecapData; kind: RecapKind; accent: string; tall: boolean }): ReactElement {
	const { t, i18n } = useTranslation();
	const hours = Math.round(recap.minutes / 60);
	const busiest = recap.months.indexOf(Math.max(...recap.months));
	const peak = Math.max(1, recap.months[busiest] ?? 1);
	const kicker = (text: string) => (
		<p className='text-[3.2cqw] font-semibold tracking-[0.12em] uppercase' style={{ color: accent }}>
			{text}
		</p>
	);
	// a word hero (genre, studio, month) is smaller than a number hero so long names still fit
	const wordHero = tall ? "text-[12cqw]" : "text-[10cqw]";
	const numberHero = tall ? "text-[22cqw]" : "text-[16cqw]";
	switch (kind) {
		case "intro":
			return (
				<>
					{recap.posters.length > 0 ? <PosterFan posters={recap.posters} tall={tall} /> : null}
					<div className={cn("flex flex-col gap-[2.6cqw]", recap.posters.length > 0 ? "mt-auto" : "my-auto")}>
						{kicker(t("recap.introKicker"))}
						<p className='text-[24cqw] leading-[0.9] font-bold tracking-tight tabular-nums'>{recap.year}</p>
						<p className='text-[4.6cqw] font-medium text-white/80'>{t("recap.introBody", { count: recap.titles })}</p>
					</div>
				</>
			);
		case "summary":
			return (
				<>
					{/* the hero takes the slack, so tiles and posters sit on the footer instead of leaving a hole above them */}
					<div className='my-auto flex flex-col gap-[3cqw]'>
						{kicker(t("recap.yearInReview", { year: recap.year }))}
						<Big value={recap.titles} unit={t("recap.titlesFinished", { count: recap.titles })} className={numberHero} />
					</div>
					<dl className={cn("grid grid-cols-2", tall ? "gap-[2.2cqw]" : "gap-[1.6cqw]")}>
						{[
							[recap.episodes.toLocaleString(), t("recap.episodes")],
							[t("recap.hoursShort", { count: hours }), t("recap.watched")],
							[recap.meanScore === null ? "–" : String(recap.meanScore), t("recap.meanScore")],
							[monthName(i18n.language, busiest, "short"), t("recap.busiestMonthShort")],
							[recap.genres[0] ? genreLabel(recap.genres[0].label) : "–", t("recap.topGenre")],
							[recap.studios[0]?.label ?? "–", t("recap.topStudio")],
						].map(([value, label]) => (
							<div
								key={label}
								className={cn(
									"flex min-w-0 flex-col-reverse rounded-[2cqw] bg-white/8 ring-1 ring-white/8",
									tall ? "gap-[0.8cqw] px-[3cqw] py-[2.8cqw]" : "gap-[0.4cqw] px-[2.6cqw] py-[1.6cqw]",
								)}>
								<dt className='truncate text-[2.9cqw] text-white/65'>{label}</dt>
								<dd className={cn("truncate font-bold tabular-nums", tall ? "text-[6.4cqw]" : "text-[5cqw]")}>{value}</dd>
							</div>
						))}
					</dl>
					{/* only the story has room for the poster row; the 4:5 post ends on the tiles */}
					{tall ? (
						<div aria-hidden className='flex gap-[1.6cqw]'>
							{recap.posters.map((title) => (
								<Cover key={title.id} id={title.id} coverUrl={title.coverUrl} className='w-[16.4cqw] ring-1 ring-white/10' />
							))}
						</div>
					) : null}
				</>
			);
		case "time":
			return (
				<>
					<div className='my-auto flex flex-col gap-[3cqw]'>
						{kicker(t("recap.timeSpent"))}
						<Big value={hours.toLocaleString()} unit={t("recap.hoursUnit", { count: hours })} className={numberHero} />
						<p className='text-balance text-white/75'>{t("recap.timeBody", { days: (recap.minutes / 1440).toFixed(1), episodes: recap.episodes.toLocaleString() })}</p>
					</div>
					{recap.longest ? (
						<div className='flex items-end gap-[4cqw] rounded-[2.6cqw] bg-black/25 p-[3cqw] ring-1 ring-white/10'>
							<Cover id={recap.longest.id} coverUrl={recap.longest.coverUrl} className={tall ? "w-[24cqw]" : "w-[16cqw]"} />
							<p className='flex min-w-0 flex-col gap-[0.8cqw] pb-[0.6cqw]'>
								<span className='text-[2.9cqw] font-semibold tracking-[0.1em] text-white/65 uppercase'>{t("recap.longest")}</span>
								<b className={cn("line-clamp-3 leading-tight", tall ? "text-[5cqw]" : "text-[4.2cqw]")}>{recap.longest.title}</b>
								<span className='text-white/70 tabular-nums'>{t("recap.hoursShort", { count: Math.round(recap.longest.minutes / 60) })}</span>
							</p>
						</div>
					) : null}
				</>
			);
		case "genres":
		case "studios": {
			const items = kind === "genres" ? recap.genres : recap.studios;
			const format = kind === "genres" ? genreLabel : undefined;
			const top = items[0];
			return (
				<>
					<div className='my-auto flex flex-col gap-[3cqw]'>
						{kicker(kind === "genres" ? t("recap.topGenres") : t("recap.studios"))}
						{top ? (
							<>
								<Big value={format ? format(top.label) : top.label} className={cn(wordHero, "text-balance")} />
								<p className='text-white/75'>{t("recap.share", { count: top.count, total: recap.titles })}</p>
							</>
						) : null}
					</div>
					<Bars items={items} accent={accent} tall={tall} format={format} />
				</>
			);
		}
		case "topRated":
			return (
				<>
					{kicker(t("recap.topRated"))}
					<ol className='grid min-h-0 flex-1 grid-rows-[repeat(4,minmax(0,1fr))] gap-[2.6cqw]'>
						{recap.topRated.map((title, index) => (
							<li key={title.id} className='flex h-full min-h-0 items-center gap-[3.2cqw]'>
								<Cover id={title.id} coverUrl={title.coverUrl} className='h-full ring-1 ring-white/10' />
								<span className='flex min-w-0 flex-1 flex-col gap-[0.6cqw]'>
									<span className='text-[2.9cqw] font-semibold text-white/55 tabular-nums'>#{index + 1}</span>
									{/* leading last: tailwind-merge drops a leading-* that comes before a text-[size] */}
									<span className={cn("font-medium text-balance", tall ? "line-clamp-3 text-[4.2cqw]" : "line-clamp-2", "leading-snug")}>{title.title}</span>
								</span>
								<b className={cn("tabular-nums", tall ? "text-[7cqw]" : "text-[5cqw]")} style={{ color: accent }}>
									{title.score}
								</b>
							</li>
						))}
					</ol>
				</>
			);
		case "months":
			return (
				<>
					<div className='my-auto flex flex-col gap-[3cqw]'>
						{kicker(t("recap.busiestMonth"))}
						<Big
							value={monthName(i18n.language, busiest)}
							unit={recap.monthsFrom === "history" ? t("recap.monthLogged", { count: recap.months[busiest] }) : t("recap.monthFinished", { count: recap.months[busiest] })}
							className={wordHero}
						/>
					</div>
					<div aria-hidden className={cn("grid grid-cols-12 grid-rows-1 gap-[1.4cqw]", tall ? "h-[86cqw]" : "h-[52cqw]")}>
						{recap.months.map((count, month) => {
							const share = count / peak;
							const top = month === busiest;
							return (
								<div key={monthName("en", month)} className='flex min-h-0 flex-col items-center gap-[1.4cqw]'>
									{/* the count sits on its bar; the bar keeps 4.5cqw free at the top for it */}
									<div className='relative w-full flex-1'>
										<span
											className={cn("absolute inset-x-0 text-center text-[2.8cqw] tabular-nums", top ? "font-bold" : "text-white/60")}
											style={{ bottom: `calc((100% - 4.5cqw) * ${share} + 0.8cqw)`, color: top ? accent : undefined }}>
											{count}
										</span>
										{/* a zero month gets its "0" and no stub bar, so it can't read as 1 */}
										{count > 0 ? (
											<span
												className='absolute inset-x-0 bottom-0 rounded-t-[1cqw]'
												style={{ height: `max(0.8cqw, calc((100% - 4.5cqw) * ${share}))`, background: top ? accent : "rgb(255 255 255 / 0.3)" }}
											/>
										) : null}
									</div>
									<span className={cn("text-[2.8cqw]", top ? "font-semibold text-white" : "text-white/60")}>{monthName(i18n.language, month, "narrow")}</span>
								</div>
							);
						})}
					</div>
				</>
			);
	}
}

/** One recap card, sized by its container width (story 9:16 or post 4:5); the export draws it at 540 px and 2x. */
export function RecapCard({
	recap,
	kind,
	service,
	username,
	format = "story",
	rounded = true,
	className,
}: {
	recap: RecapData;
	kind: RecapKind;
	service: AccountService;
	username: string;
	format?: RecapFormat;
	rounded?: boolean;
	className?: string;
}): ReactElement {
	const brand = BRAND[service];
	return (
		<div className={cn("@container w-full", className)}>
			<div
				className={cn(
					"relative isolate flex w-full flex-col gap-[3cqw] overflow-hidden p-[5.5cqw] text-left text-[3.6cqw] text-white",
					format === "story" ? "aspect-9/16" : "aspect-4/5",
					rounded && "rounded-[4cqw]",
				)}
				style={{ background: brand.background } as CSSProperties}>
				{recap.backdrops[kind] ? (
					<>
						<img
							src={mediaImageUrl("cover", recap.backdrops[kind].id, recap.backdrops[kind].coverUrl || undefined)}
							alt=''
							aria-hidden
							className='absolute inset-0 -z-20 size-full scale-125 object-cover blur-[3cqw] brightness-[0.55] saturate-[1.15]'
						/>
						{/* service tint, darker at the bottom where the footer and long text sit */}
						<div className='absolute inset-0 -z-10' style={{ background: brand.tint }} />
					</>
				) : null}
				<div className='flex items-center justify-between text-[3.4cqw] font-semibold tracking-wide text-white/75'>
					<ServiceLogo service={service} className='size-[6cqw]' />
					<span className='tabular-nums'>{recap.year}</span>
				</div>
				<div className={cn("flex min-h-0 flex-1 flex-col", format === "story" ? "gap-[4cqw]" : "gap-[2.6cqw]")}>
					<Body recap={recap} kind={kind} accent={brand.accent} tall={format === "story"} />
				</div>
				<p className='mt-[3cqw] truncate text-[3cqw] text-white/60'>{username ? `@${username} · ${serviceLabel(service)}` : serviceLabel(service)}</p>
			</div>
		</div>
	);
}

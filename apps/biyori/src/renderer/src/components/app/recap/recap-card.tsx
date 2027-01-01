import { useTranslation } from "@biyori/translations/react";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { type CSSProperties, Fragment, type ReactElement, type ReactNode, useRef, useState } from "react";
import LogoMark from "@/assets/logo.svg?react";
import { formatScore } from "@/lib/anilist-score";
import { mediaImageUrl } from "@/lib/media-url";
import { profileInitials } from "@/lib/profile-initials";
import { type BoardPanel, boardLayout, splitRows } from "@/mainview/components/app/recap/board-layout";
import { type AccountService, ServiceLogo, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { useAnilistScoreFormat } from "@/mainview/lib/anilist-score-format";
import { genreLabel } from "@/mainview/lib/anime-list-filter";
import { cn } from "@/mainview/lib/utils";
import type { AppRouter } from "@/shared/app-router";

export type RecapData = NonNullable<inferRouterOutputs<AppRouter>["recap"]["get"]["recap"]>;
export type RecapKind = RecapData["cards"][number];
export type RecapProfile = inferRouterOutputs<AppRouter>["recap"]["get"]["profile"];
type RecapExport = inferRouterInputs<AppRouter>["recap"]["save"];
export type RecapFormat = RecapExport["format"];
export type RecapQuality = RecapExport["quality"];

/** Service brand (pick 4A): its colours and mark on every card. */
const BRAND: Record<AccountService, { background: string; tint: string; accent: string; ink: string }> = {
	anilist: {
		background: "linear-gradient(165deg, #0b1622 0%, #152232 55%, #0b1622 100%)",
		tint: "linear-gradient(180deg, rgb(11 22 34 / 0.55) 0%, rgb(21 34 50 / 0.72) 45%, rgb(11 22 34 / 0.94) 100%)",
		accent: "#02a9ff",
		ink: "11 22 34",
	},
	myanimelist: {
		background: "linear-gradient(165deg, #0d1526 0%, #1c2d55 55%, #0d1526 100%)",
		tint: "linear-gradient(180deg, rgb(13 21 38 / 0.55) 0%, rgb(28 45 85 / 0.72) 45%, rgb(13 21 38 / 0.94) 100%)",
		accent: "#7f9ce6",
		ink: "13 21 38",
	},
	kitsu: {
		background: "linear-gradient(165deg, #1b1320 0%, #3a2438 55%, #1b1320 100%)",
		tint: "linear-gradient(180deg, rgb(27 19 32 / 0.55) 0%, rgb(58 36 56 / 0.72) 45%, rgb(27 19 32 / 0.94) 100%)",
		accent: "#f75239",
		ink: "27 19 32",
	},
};

/** No fade-in: the export captures it as soon as it has loaded. A GIF stays on its first frame. Initials stay when there is none or it fails. */
function ProfileAvatar({ profile, className }: { profile: RecapProfile; className: string }): ReactElement {
	const avatar = useFirstImage([profile.avatarUrl && mediaImageUrl("avatar", profile.id, profile.avatarUrl), profile.avatarUrl]);
	const still = useRef<HTMLCanvasElement>(null);
	return (
		<span className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#24364a] font-semibold text-white", className)}>
			{profileInitials(profile.username)}
			{avatar ? (
				<>
					{/* the canvas shows the picture: drawImage always takes a GIF's first frame. The export shows the img instead: canvases go missing in its screenshot */}
					<img
						key={avatar.src}
						src={avatar.src}
						alt=''
						className='invisible absolute inset-0 size-full object-cover group-data-export:visible'
						onLoad={({ currentTarget: image }) => {
							const canvas = still.current;
							if (canvas) {
								canvas.width = image.naturalWidth;
								canvas.height = image.naturalHeight;
								canvas.getContext("2d")?.drawImage(image, 0, 0);
							}
						}}
						onError={avatar.onError}
					/>
					<canvas ref={still} className='absolute inset-0 size-full object-cover group-data-export:hidden' />
				</>
			) : null}
		</span>
	);
}

/** The first picture that loads; none does: null. */
function useFirstImage(candidates: ReadonlyArray<string | undefined>): { src: string; onError: () => void } | null {
	const sources = candidates.filter(Boolean);
	const [failed, setFailed] = useState(0);
	const src = sources[failed];
	return src ? { src, onError: () => setFailed((count) => count + 1) } : null;
}

/** The user's banner from the cache, else straight from the service, else the best rated title's (Kitsu's signed links expire). */
const bannerSources = (recap: RecapData, profile: RecapProfile) => [
	profile.bannerUrl && mediaImageUrl("profile-banner", profile.id, profile.bannerUrl),
	profile.bannerUrl,
	recap.banner ? mediaImageUrl("banner", recap.banner.id, recap.banner.url) : undefined,
];

/** Without a banner the poster backdrop shows. */
function IntroBanner({ recap, profile, tall }: { recap: RecapData; profile: RecapProfile; tall: boolean }): ReactElement | null {
	const banner = useFirstImage(bannerSources(recap, profile));
	if (!banner) {
		return null;
	}
	return (
		<div aria-hidden className={cn("absolute inset-x-0 top-0 -z-10 mask-[linear-gradient(#000_35%,transparent)]", tall ? "h-[44cqw]" : "h-[30cqw]")}>
			<img key={banner.src} src={banner.src} alt='' className='size-full object-cover' onError={banner.onError} />
			{/* keeps the logo and the year readable on a bright banner */}
			<div className='absolute inset-0 bg-linear-to-b from-black/75 to-transparent to-60%' />
		</div>
	);
}

function monthName(language: string, month: number, style: "long" | "short" | "narrow" = "long"): string {
	return new Date(2000, month, 1).toLocaleString(language, { month: style });
}

function weekdayName(language: string, weekday: number): string {
	return new Date(2024, 0, 7 + weekday).toLocaleDateString(language, { weekday: "long" });
}

/** "+61" or "−17"; no change is an empty string */
const signed = (value: number) => (value === 0 ? "" : `${value > 0 ? "+" : "−"}${Math.abs(value).toLocaleString()}`);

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
						className={cn("absolute top-1/2 left-1/2 shadow-[0_2cqw_6cqw_rgb(0_0_0/0.55)] ring-1 ring-white/15", tall ? "w-[30cqw]" : "w-[15cqw]")}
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
		<p className={cn("text-[length:calc(13*var(--u,1cqw))] font-bold tracking-tight tabular-nums wrap-break-word", className, "leading-[0.95]")}>
			{value}
			{unit ? <span className='ml-[calc(2*var(--u,1cqw))] inline-block text-[length:calc(4*var(--u,1cqw))] font-medium tracking-normal text-white/70'>{unit}</span> : null}
		</p>
	);
}

/** "9 more than 2025"; green only when it went up, never red */
function Versus({ diff, more, fewer, same }: { diff: number; more: string; fewer: string; same: string }): ReactElement {
	return (
		<p className={cn("text-[4.2cqw] font-semibold tabular-nums", diff > 0 ? "text-emerald-400" : "text-white/65")}>
			{diff > 0 ? <span aria-hidden>▲ </span> : null}
			{diff > 0 ? more : diff < 0 ? fewer : same}
		</p>
	);
}

/** First and latest finish of the year, two tilted posters with the text in the free corners. */
function Bookends({ recap, accent, tall }: { recap: RecapData; accent: string; tall: boolean }): ReactElement | null {
	const { t, i18n } = useTranslation();
	if (!recap.bookends) {
		return null;
	}
	const { first, last } = recap.bookends;
	const day = (date: string) => new Date(`${date}T00:00`).toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
	const running = recap.year === new Date().getFullYear();
	const poster = cn("absolute rounded-[1.8cqw] shadow-[0_2cqw_6cqw_rgb(0_0_0/0.6)] ring-1 ring-white/15", tall ? "w-[46cqw]" : "w-[34cqw]");
	const label = cn("absolute flex flex-col gap-[0.8cqw]", tall ? "w-[36cqw]" : "w-[46cqw]");
	const name = cn("line-clamp-4 leading-tight", tall ? "text-[5cqw]" : "text-[4.4cqw]");
	return (
		<>
			<p className='text-[3.2cqw] font-semibold tracking-[0.12em] uppercase' style={{ color: accent }}>
				{running ? t("recap.bookendsNow") : t("recap.bookends")}
			</p>
			<div className='relative min-h-0 flex-1'>
				<Cover id={first.id} coverUrl={first.coverUrl} className={cn(poster, "top-[2cqw] left-[1.5cqw] -rotate-3")} />
				<Cover id={last.id} coverUrl={last.coverUrl} className={cn(poster, "right-[1.5cqw] bottom-[2cqw] rotate-3")} />
				<p className={cn(label, "right-0", tall ? "top-[10cqw]" : "top-[3cqw]")}>
					<span className='text-[3.2cqw] font-semibold' style={{ color: accent }}>
						{t("recap.firstOn", { date: day(first.date) })}
					</span>
					<b className={name}>{first.title}</b>
				</p>
				<p className={cn(label, "left-0 text-right", tall ? "bottom-[10cqw]" : "bottom-[3cqw]")}>
					<span className='text-[3.2cqw] font-semibold' style={{ color: accent }}>
						{t(running ? "recap.latestOn" : "recap.lastOn", { date: day(last.date) })}
					</span>
					<b className={name}>{last.title}</b>
				</p>
			</div>
		</>
	);
}

/** Tags and genres that become a role in the fan title; anything else is "<theme> Fan". */
const ROLES = {
	Magic: "fan.roles.magic",
	Isekai: "fan.roles.isekai",
	Reincarnation: "fan.roles.reincarnation",
	Swordplay: "fan.roles.swordplay",
	Demons: "fan.roles.demons",
	Medieval: "fan.roles.medieval",
	School: "fan.roles.school",
	"Super Power": "fan.roles.superPower",
	"Urban Fantasy": "fan.roles.urbanFantasy",
	Action: "fan.roles.action",
	Adventure: "fan.roles.adventure",
	Comedy: "fan.roles.comedy",
	Drama: "fan.roles.drama",
	Fantasy: "fan.roles.fantasy",
	Horror: "fan.roles.horror",
	Mystery: "fan.roles.mystery",
	Romance: "fan.roles.romance",
	"Sci-Fi": "fan.roles.scifi",
	"Slice of Life": "fan.roles.sliceOfLife",
	Sports: "fan.roles.sports",
	Supernatural: "fan.roles.supernatural",
	Thriller: "fan.roles.thriller",
	Psychological: "fan.roles.psychological",
	Music: "fan.roles.music",
	Mecha: "fan.roles.mecha",
} as const;

function timeWordKey(hour: number) {
	const key = rhythmLabelKey(hour);
	return key === "fan.nightOwl" ? "fan.timeMidnight" : key === "fan.earlyBird" ? "fan.timeMorning" : key === "fan.daytime" ? "fan.timeDaytime" : "fan.timeEvening";
}

/** "The Evening Mage": when they watch + their top tag as a role. */
function useFanTitle({ theme, fan }: RecapData): { title: string; time: string | null; themeName: string } | null {
	const { t } = useTranslation();
	if (!theme) {
		return null;
	}
	const themeName = theme.from === "genre" ? genreLabel(theme.name) : theme.name;
	const role = theme.name in ROLES ? t(ROLES[theme.name as keyof typeof ROLES]) : t("fan.roleFallback", { theme: themeName });
	const time = fan?.rhythm ? t(timeWordKey(fan.rhythm.peakHour)) : null;
	return { title: time ? t("fan.titleFull", { time, role }) : t("fan.titleShort", { role }), time, themeName };
}

const hourLabel = (language: string, hour: number) => new Date(2024, 0, 1, hour).toLocaleTimeString(language, { hour: "numeric" });

/** The fan title with the facts it comes from. */
function FanTitle({ recap, accent, tall }: { recap: RecapData; accent: string; tall: boolean }): ReactElement | null {
	const { t, i18n } = useTranslation();
	const { theme, fan } = recap;
	const fanTitle = useFanTitle(recap);
	if (!theme || !fanTitle) {
		return null;
	}
	const { title, time, themeName } = fanTitle;
	const why = [
		fan?.rhythm && time ? [time, t("fan.whyTime", { hour: hourLabel(i18n.language, fan.rhythm.peakHour) })] : null,
		[themeName, t(theme.from === "tag" ? "fan.whyTag" : "fan.whyGenre", { count: theme.count, total: recap.titles })],
		fan?.discovery && fan.discovery.dated > 0
			? [fan.discovery.simulcastShare >= 50 ? t("fan.seasonal") : t("fan.archive"), t("fan.whySimulcast", { share: fan.discovery.simulcastShare })]
			: null,
	].filter((row) => row !== null);
	return (
		<>
			<div className='my-auto flex flex-col gap-[3cqw]'>
				<p className='text-[3.2cqw] font-semibold tracking-[0.12em] uppercase' style={{ color: accent }}>
					{t("fan.titleKicker", { year: recap.year })}
				</p>
				<Big value={title} className={cn("text-balance", tall ? "text-[15cqw]" : "text-[11cqw]")} />
			</div>
			<dl className={cn("flex flex-col", tall ? "gap-[2cqw]" : "gap-[1.6cqw]")}>
				{why.map(([label, fact]) => (
					<div key={label} className={cn("flex flex-col gap-[0.4cqw] rounded-[2cqw] bg-white/8 px-[3cqw] ring-1 ring-white/8", tall ? "py-[2.6cqw]" : "py-[1.6cqw]")}>
						<dt className='text-[4.6cqw] font-bold'>{label}</dt>
						<dd className='text-[3.2cqw] text-white/70'>{fact}</dd>
					</div>
				))}
			</dl>
		</>
	);
}

function Body({ recap, kind, accent, tall, locked }: { recap: RecapData; kind: RecapKind; accent: string; tall: boolean; locked: boolean }): ReactElement {
	const { t, i18n } = useTranslation();
	const scoreFormat = useAnilistScoreFormat();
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
	const previous = recap.previous;
	const lastYear = recap.year - 1;
	const hoursDiff = previous ? hours - Math.round(previous.minutes / 60) : 0;
	switch (kind) {
		case "bookends":
			return <Bookends recap={recap} accent={accent} tall={tall} />;
		case "fanTitle":
			return <FanTitle recap={recap} accent={accent} tall={tall} />;
		case "taste":
		case "rhythm":
		case "discovery":
		case "themes":
			return <>{recap.fan ? <FanInsightBody kind={kind} fan={recap.fan} accent={accent} tall={tall} /> : null}</>;
		case "intro":
			return (
				<>
					{recap.posters.length > 0 ? (
						<div className={cn("flex min-h-0 flex-1 flex-col", locked && "blur-[3cqw]")}>
							<PosterFan posters={recap.posters} tall={tall} />
						</div>
					) : null}
					<div className={cn("flex flex-col gap-[2.6cqw]", recap.posters.length > 0 ? "mt-auto" : "my-auto")}>
						{kicker(t("recap.introKicker"))}
						<p className='text-[24cqw] leading-[0.9] font-bold tracking-tight tabular-nums'>{recap.year}</p>
						<p className={cn("text-[4.6cqw] font-medium text-white/80", locked && "blur-[2cqw]")}>{t("recap.introBody", { count: recap.titles })}</p>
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
						{previous ? (
							<Versus
								diff={recap.titles - previous.titles}
								more={t("recap.moreTitles", { count: recap.titles - previous.titles, year: lastYear })}
								fewer={t("recap.fewerTitles", { count: previous.titles - recap.titles, year: lastYear })}
								same={t("recap.sameAs", { year: lastYear })}
							/>
						) : null}
					</div>
					<dl className={cn("grid grid-cols-2", tall ? "gap-[2.2cqw]" : "gap-[1.6cqw]")}>
						{[
							[recap.episodes.toLocaleString(), t("recap.episodes"), previous ? signed(recap.episodes - previous.episodes) : ""],
							[t("recap.hoursShort", { count: hours }), t("recap.watched"), hoursDiff === 0 ? "" : `${signed(hoursDiff)} h`],
							[
								recap.meanScore === null ? "–" : String(recap.meanScore),
								t("recap.meanScore"),
								recap.meanScore !== null && previous?.meanScore != null ? signed(Math.round((recap.meanScore - previous.meanScore) * 10) / 10) : "",
							],
							[recap.months[busiest] ? monthName(i18n.language, busiest, "short") : "–", t("recap.busiestMonthShort")],
							[recap.genres[0] ? genreLabel(recap.genres[0].label) : "–", t("recap.topGenre")],
							[recap.studios[0]?.label ?? "–", t("recap.topStudio")],
						].map(([value, label, change]) => (
							<div
								key={label}
								className={cn(
									"flex min-w-0 flex-col-reverse rounded-[2cqw] bg-white/8 ring-1 ring-white/8",
									tall ? "gap-[0.8cqw] px-[3cqw] py-[2.8cqw]" : "gap-[0.4cqw] px-[2.6cqw] py-[1.6cqw]",
								)}>
								<dt className='truncate text-[2.9cqw] text-white/65'>{label}</dt>
								<dd className={cn("truncate font-bold tabular-nums", tall ? "text-[6.4cqw]" : "text-[5cqw]")}>
									{value}
									{change ? <span className={cn("ml-[1.6cqw] text-[3.2cqw] font-semibold", change.startsWith("+") ? "text-emerald-400" : "text-white/60")}>{change}</span> : null}
								</dd>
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
						{previous ? (
							<Versus
								diff={hoursDiff}
								more={t("recap.moreHours", { count: hoursDiff, year: lastYear })}
								fewer={t("recap.fewerHours", { count: -hoursDiff, year: lastYear })}
								same={t("recap.sameAs", { year: lastYear })}
							/>
						) : null}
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
									{formatScore(title.score, scoreFormat)}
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

/** The card's subject, blurred, under the service tint. */
function Backdrop({ recap, kind, tint }: { recap: RecapData; kind: RecapKind; tint: string }): ReactElement | null {
	const title = recap.backdrops[kind];
	if (!title) {
		return null;
	}
	return (
		<>
			<img
				src={mediaImageUrl("cover", title.id, title.coverUrl || undefined)}
				alt=''
				aria-hidden
				className='absolute inset-0 -z-20 size-full scale-125 object-cover blur-[3cqw] brightness-[0.55] saturate-[1.15]'
			/>
			{/* darker at the bottom where the footer and long text sit */}
			<div className='absolute inset-0 -z-10' style={{ background: tint }} />
		</>
	);
}

/** 1 px of the 1920 px wide board, whatever size it is drawn at */
const px = (value: number) => `${(value / 19.2).toFixed(4)}cqw`;
const BOARD_FONT = '"Barlow Condensed", var(--app-font, system-ui), sans-serif';

/** Big condensed text on one line: at most `size` px, smaller when it would not fit in `width` px. */
function Headline({ text, size, width }: { text: string; size: number; width: number }): ReactElement {
	return (
		<p
			className='truncate leading-[0.92] font-bold'
			// 0.42: the font's average letter width; the padding keeps truncate from cutting descenders
			style={{ fontFamily: BOARD_FONT, fontSize: px(Math.min(size, width / (text.length * 0.42))), paddingBottom: "0.12em" }}>
			{text}
		</p>
	);
}

/** Small bars beside a headline; `top` is drawn in the accent colour. */
function BoardBars({ values, labels, top, accent }: { values: readonly number[]; labels: ReadonlyArray<string | number>; top?: number; accent: string }): ReactElement {
	const peak = Math.max(1, ...values);
	return (
		<div aria-hidden className='min-w-0 flex-1'>
			<div className='flex items-end' style={{ height: px(84), gap: px(5) }}>
				{values.map((value, index) => (
					<span
						// biome-ignore lint/suspicious/noArrayIndexKey: months, hours or years, never reordered
						key={index}
						className='min-w-0 flex-1'
						style={{ height: `${Math.max(3, (value / peak) * 100)}%`, borderRadius: `${px(4)} ${px(4)} 0 0`, background: index === top ? accent : "rgb(255 255 255 / 0.72)" }}
					/>
				))}
			</div>
			<div
				className={cn("flex text-white/80 tabular-nums", labels.length === values.length ? "text-center *:min-w-0 *:flex-1" : "justify-between")}
				style={{ fontSize: px(16), marginTop: px(3), gap: labels.length === values.length ? px(5) : undefined }}>
				{labels.map((label, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: J appears three times
					<span key={index}>{label}</span>
				))}
			</div>
		</div>
	);
}

/** One slanted panel: art, a scrim in the service colour, text at the bottom. */
function BoardPanelView({
	panel,
	sources,
	focus = "50% 50%",
	children,
}: {
	panel: BoardPanel;
	sources: ReadonlyArray<string | undefined>;
	focus?: string;
	children: ReactNode;
}): ReactElement {
	const art = useFirstImage(sources);
	return (
		<div
			// the mask flattens art and scrim before the cut; clipped one by one, the art shines through along the edge
			className='absolute overflow-hidden bg-white/9 mask-[linear-gradient(#000,#000)]'
			style={{ left: px(panel.left), top: px(panel.top), width: px(panel.width), height: px(panel.height), clipPath: panel.clipPath }}>
			{art ? <img key={art.src} src={art.src} alt='' className='absolute inset-0 size-full object-cover' style={{ objectPosition: focus }} onError={art.onError} /> : null}
			<div className='absolute inset-0 bg-[linear-gradient(0deg,rgb(var(--ink)/0.95),rgb(var(--ink)/0.72)_46%,rgb(var(--ink)/0.12)_92%)]' />
			<div className='absolute' style={{ left: px(panel.text.left), right: px(panel.text.right), bottom: px(panel.text.bottom) }}>
				{children}
			</div>
		</div>
	);
}

/** "Fantasy 29, Adventure 27": the runners-up under a headline. */
function RunnersUp({ items }: { items: ReadonlyArray<{ label: string; count: number }> }): ReactElement | null {
	return items.length > 0 ? (
		<BoardNote>
			{items.map((item, index) => (
				<Fragment key={item.label}>
					{index > 0 ? ", " : null}
					<span className='whitespace-nowrap'>
						{item.label} <b>{item.count}</b>
					</span>
				</Fragment>
			))}
		</BoardNote>
	) : null;
}

function BoardNote({ children }: { children: ReactNode }): ReactElement {
	return (
		<p className='line-clamp-3 text-white/80 [&_b]:font-semibold [&_b]:text-white' style={{ fontSize: px(18.5), marginTop: px(8) }}>
			{children}
		</p>
	);
}

const BOARD_FACTS = ["months", "topRated", "rhythm", "genres", "studios", "themes", "taste", "discovery"] as const satisfies readonly RecapKind[];

/** Panel widths within a row, relative to each other. */
const BOARD_WEIGHTS: Record<(typeof BOARD_FACTS)[number], number> = { months: 1, topRated: 1.2, rhythm: 1, genres: 1, studios: 1, themes: 1, taste: 1.5, discovery: 1.1 };

/** Both titles of the "From … to …" line stay readable when they are long. */
const shortTitle = (title: string) => (title.length > 40 ? `${title.slice(0, 39).trimEnd()}…` : title);

/** One fact on the board: a headline, what it means, and the numbers behind it. */
function BoardFact({ recap, kind, width, accent }: { recap: RecapData; kind: (typeof BOARD_FACTS)[number]; width: number; accent: string }): ReactElement | null {
	const { t, i18n } = useTranslation();
	const scoreFormat = useAnilistScoreFormat();
	const { fan } = recap;
	const label = "text-white/80";
	switch (kind) {
		case "months": {
			const busiest = recap.months.indexOf(Math.max(...recap.months));
			const count = recap.months[busiest];
			return (
				<div className='flex items-end' style={{ gap: px(30) }}>
					<div className='shrink-0'>
						<Headline text={monthName(i18n.language, busiest)} size={84} width={width / 2} />
						<p className={label}>{t("recap.boardMonth")}</p>
						<p className={label}>{recap.monthsFrom === "history" ? t("recap.boardEpisodes", { count }) : t("recap.monthFinished", { count })}</p>
					</div>
					<BoardBars values={recap.months} labels={recap.months.map((_, month) => monthName(i18n.language, month, "narrow"))} top={busiest} accent={accent} />
				</div>
			);
		}
		case "topRated":
			return (
				<>
					<p className='font-semibold' style={{ marginBottom: px(6) }}>
						{t("recap.topRated")}
					</p>
					<ol>
						{recap.topRated.map((title) => (
							<li key={title.id} className='flex justify-between' style={{ gap: px(16), lineHeight: px(34) }}>
								<span className='truncate'>{title.title}</span>
								<b className='tabular-nums'>{formatScore(title.score, scoreFormat)}</b>
							</li>
						))}
					</ol>
				</>
			);
		case "rhythm": {
			if (!fan?.rhythm) {
				return null;
			}
			const { hours, peakHour, peakWeekday, streakDays, biggestDay } = fan.rhythm;
			return (
				<>
					<div className='flex items-end' style={{ gap: px(30) }}>
						<div className='shrink-0'>
							<Headline text={hourLabel(i18n.language, peakHour)} size={84} width={width / 2} />
							<p className={label}>{t("recap.boardWeekday", { weekday: weekdayName(i18n.language, peakWeekday) })}</p>
						</div>
						<BoardBars values={hours} labels={[0, 6, 12, 18, 23]} top={peakHour} accent={accent} />
					</div>
					<BoardNote>{t("recap.boardStreak", { days: streakDays, count: biggestDay.episodes })}</BoardNote>
				</>
			);
		}
		case "taste": {
			if (!fan?.taste) {
				return null;
			}
			const { mean, rated, love, hate } = fan.taste;
			const takes = [...love.slice(0, 1).map((take) => ({ ...take, up: true })), ...hate.slice(0, 1).map((take) => ({ ...take, up: false }))];
			return (
				<>
					<Headline text={signed(mean) || "±0"} size={74} width={width} />
					<p className={label}>{t(mean >= 0 ? "recap.boardTasteAbove" : "recap.boardTasteBelow", { count: rated })}</p>
					{takes.map((take) => (
						<div key={`${take.up}-${take.id}`} className='flex text-white/80' style={{ gap: px(8), fontSize: px(18.5), marginTop: px(6) }}>
							<span aria-hidden className={take.up ? "text-emerald-400" : "text-red-400"}>
								{take.up ? "▲" : "▼"}
							</span>
							<span className='min-w-0 flex-1 truncate font-semibold text-white'>{take.title}</span>
							<span className='shrink-0 tabular-nums'>{t("fan.youVsCrowd", { you: take.you, crowd: take.crowd })}</span>
						</div>
					))}
				</>
			);
		}
		case "genres":
		case "studios":
		case "themes": {
			const items =
				kind === "genres"
					? recap.genres.map((genre) => ({ ...genre, label: genreLabel(genre.label) }))
					: kind === "studios"
						? recap.studios
						: (fan?.themes?.tags ?? []).map((tag) => ({ label: tag.name, count: tag.count }));
			const [top, ...others] = items;
			if (!top) {
				return null;
			}
			return (
				<>
					<Headline text={top.label} size={74} width={width} />
					<p className={label}>
						{kind === "genres"
							? t("recap.boardGenre", { hits: top.count, count: recap.titles })
							: t(kind === "studios" ? "recap.boardStudio" : "recap.boardTheme", { count: top.count })}
					</p>
					<RunnersUp items={others.slice(0, width < 300 ? 3 : 5)} />
				</>
			);
		}
		case "discovery": {
			if (!fan?.discovery) {
				return null;
			}
			const { simulcastShare, eras, obscure } = fan.discovery;
			const allEras = eras.map((era) => `'${String(era.from).slice(2)}`);
			// 36 px per label beside a 203 px headline; no room: only the first and last year
			const eraLabels = allEras.length * 36 > width - 203 ? [allEras[0], allEras[allEras.length - 1]] : allEras;
			return (
				<>
					<div className='flex items-end' style={{ gap: px(28) }}>
						<div className='shrink-0'>
							<Headline text={`${simulcastShare}%`} size={74} width={width / 2} />
							<p className={label}>{t("recap.boardSeason")}</p>
						</div>
						{eras.length > 1 ? <BoardBars values={eras.map((era) => era.count)} labels={eraLabels} accent={accent} /> : null}
					</div>
					{obscure ? (
						<BoardNote>
							{t("fan.obscure")} <b>{obscure.title}</b>, {t("fan.members", { count: obscure.popularity })}
						</BoardNote>
					) : null}
				</>
			);
		}
	}
}

/** The whole year in one 16:9 image, as a manga page with one fact per slanted panel. Only exported, never a card in the story. */
export function RecapMangaPage({ recap, service, profile }: { recap: RecapData; service: AccountService; profile: RecapProfile }): ReactElement {
	const { t, i18n } = useTranslation();
	const fanTitle = useFanTitle(recap);
	const brand = BRAND[service];
	const { previous, bookends, longest } = recap;
	const hours = Math.round(recap.minutes / 60);
	const hoursDiff = previous ? hours - Math.round(previous.minutes / 60) : 0;
	const rows = splitRows(BOARD_FACTS.filter((kind) => recap.cards.includes(kind)));
	const [[hero, time], ...facts] = boardLayout([recap.minutes > 0 ? [1195, 725] : [1], ...rows.map((row) => row.map((kind) => BOARD_WEIGHTS[kind]))]);
	const cover = (kind: RecapKind) => {
		const title = recap.backdrops[kind];
		return title?.coverUrl ? mediaImageUrl("cover", title.id, title.coverUrl) : undefined;
	};
	const art = (kind: RecapKind) => {
		const title = recap.backdrops[kind];
		// a genre's best title often has a plain banner; its poster never is
		return [title?.bannerUrl && kind !== "genres" ? mediaImageUrl("banner", title.id, title.bannerUrl) : undefined, cover(kind)];
	};
	const day = (date: string) => new Date(`${date}T00:00`).toLocaleDateString(i18n.language, { day: "numeric", month: "short" });
	const totals: Array<[string, string]> = [
		[t("recap.boardTitles", { count: recap.titles }), previous ? signed(recap.titles - previous.titles) : ""],
		[t("recap.boardEpisodes", { count: recap.episodes }), previous ? signed(recap.episodes - previous.episodes) : ""],
	];
	if (recap.meanScore !== null) {
		totals.push([t("recap.boardScore", { score: recap.meanScore }), previous?.meanScore != null ? signed(Math.round((recap.meanScore - previous.meanScore) * 10) / 10) : ""]);
	}
	return (
		<div className='@container w-full'>
			<div
				className='relative aspect-video w-full overflow-hidden text-left leading-[1.35] font-medium text-white tabular-nums'
				style={{ "--ink": brand.ink, background: `rgb(${brand.ink})`, fontSize: px(21) } as CSSProperties}>
				{/* the top of a tall banner holds the faces */}
				<BoardPanelView panel={hero} sources={[...bannerSources(recap, profile), cover("summary")]} focus='50% 16%'>
					<div className='flex items-center font-semibold' style={{ gap: px(14), marginBottom: px(12) }}>
						{profile.username ? (
							<>
								<ProfileAvatar profile={profile} className='size-[2.7cqw] text-[1cqw]' />
								<span className='truncate'>@{profile.username}</span>
							</>
						) : null}
						<span className='shrink-0 font-medium text-white/80'>{t("recap.boardYear", { year: recap.year })}</span>
					</div>
					<Headline text={fanTitle?.title ?? t("recap.introKicker")} size={146} width={hero.text.width} />
					<p className='flex font-semibold' style={{ gap: px(26), fontSize: px(23), marginTop: px(8) }}>
						{totals.map(([value, change]) => (
							<span key={value}>
								{value} {change ? <span className={change.startsWith("+") ? "text-emerald-400" : "text-white/80"}>{change}</span> : null}
							</span>
						))}
					</p>
					{bookends ? (
						<p className='truncate text-white/80' style={{ fontSize: px(18.5), marginTop: px(8) }}>
							{t("recap.boardSpan", {
								first: shortTitle(bookends.first.title),
								from: day(bookends.first.date),
								last: shortTitle(bookends.last.title),
								to: day(bookends.last.date),
							})}
						</p>
					) : null}
				</BoardPanelView>
				{time ? (
					<BoardPanelView panel={time} sources={art("time")}>
						<Headline text={t("recap.hoursShort", { count: hours })} size={140} width={time.text.width} />
						<p className='text-white/80'>
							{t("recap.boardDays", { days: (recap.minutes / 1440).toFixed(1) })}
							{hoursDiff === 0 ? null : `, ${t(hoursDiff > 0 ? "recap.moreHours" : "recap.fewerHours", { count: Math.abs(hoursDiff), year: recap.year - 1 })}`}
						</p>
						{longest ? (
							<BoardNote>
								{t("recap.longest")}: <b>{longest.title}</b>, {t("recap.hoursShort", { count: Math.round(longest.minutes / 60) })}
							</BoardNote>
						) : null}
					</BoardPanelView>
				) : null}
				{rows.map((row, index) =>
					row.map((kind, position) => (
						<BoardPanelView key={kind} panel={facts[index][position]} sources={art(kind)}>
							<BoardFact recap={recap} kind={kind} width={facts[index][position].text.width} accent={brand.accent} />
						</BoardPanelView>
					)),
				)}
				<div className='absolute flex items-center' style={{ top: px(26), right: px(28), gap: px(10) }}>
					<ServiceLogo service={service} className='size-[1.15cqw]' />
					<LogoMark aria-hidden className='size-[1.65cqw] opacity-80' />
				</div>
			</div>
		</div>
	);
}

/** A tile's content is drawn like a 4:5 card; the ratio keeps it from outgrowing a wide, low tile. */
function Tile({ children }: { children: ReactNode }): ReactElement {
	return (
		<div className='flex min-h-0 min-w-0 justify-center overflow-hidden rounded-[0.85cqw] bg-white/6 ring-1 ring-white/8 ring-inset'>
			<div className='@container aspect-[15/16] h-full max-w-full'>
				<div className='flex h-full flex-col gap-[2.6cqw] p-[5.5cqw] text-[3.6cqw]'>{children}</div>
			</div>
		</div>
	);
}

/** The image reads as a poster, not as the story: title first, then the year, then the taste. */
const CARDS_ORDER = ["fanTitle", "bookends", "time", "topRated", "months", "genres", "studios", "taste", "themes", "rhythm", "discovery"] as const satisfies readonly RecapKind[];

/** The year's totals and every other card in one 16:9 image, on the plain service background: a poster behind it tints every card. Only exported, never a card in the story. */
export function RecapCardsBoard({ recap, service, profile }: { recap: RecapData; service: AccountService; profile: RecapProfile }): ReactElement {
	const { t } = useTranslation();
	const banner = useFirstImage(bannerSources(recap, profile));
	const brand = BRAND[service];
	const { previous } = recap;
	const hours = Math.round(recap.minutes / 60);
	const hoursDiff = previous ? hours - Math.round(previous.minutes / 60) : 0;
	const kinds = CARDS_ORDER.filter((kind) => recap.cards.includes(kind));
	const rows = kinds.length > 4 ? 2 : 1;
	// posters take the slot an odd number of cards leaves free
	const posters = recap.posters.length > 0 && (kinds.length === 0 || kinds.length % rows > 0);
	const columns = Math.max(1, Math.ceil(kinds.length / rows));
	const stats = [
		[recap.titles.toLocaleString(), t("recap.titlesFinished", { count: recap.titles }), previous ? signed(recap.titles - previous.titles) : ""],
		[recap.episodes.toLocaleString(), t("recap.episodes"), previous ? signed(recap.episodes - previous.episodes) : ""],
		[t("recap.hoursShort", { count: hours }), t("recap.watched"), hoursDiff === 0 ? "" : `${signed(hoursDiff)} h`],
		[
			recap.meanScore === null ? "–" : String(recap.meanScore),
			t("recap.meanScore"),
			recap.meanScore !== null && previous?.meanScore != null ? signed(Math.round((recap.meanScore - previous.meanScore) * 10) / 10) : "",
		],
	];
	return (
		<div className='@container w-full'>
			<div
				className='relative isolate flex aspect-video w-full flex-col gap-[1.05cqw] overflow-hidden px-[2.5cqw] pt-[2.3cqw] pb-[1.6cqw] text-left text-white'
				style={{ background: brand.background }}>
				{/* the mask flattens art and scrim before the corners are cut, else the art shines through the edge */}
				<div className='relative isolate flex h-[9.2cqw] shrink-0 items-center gap-[1.5cqw] overflow-hidden rounded-[0.85cqw] bg-white/6 mask-[linear-gradient(#000,#000)] px-[1.9cqw]'>
					{banner ? (
						<>
							<img key={banner.src} src={banner.src} alt='' className='absolute inset-0 -z-20 size-full object-cover' onError={banner.onError} />
							<div className='absolute inset-0 -z-10 opacity-80' style={{ background: brand.background }} />
						</>
					) : null}
					{profile.username ? <ProfileAvatar profile={profile} className='size-[5.8cqw] text-[2cqw] ring-[0.2cqw] ring-black/50' /> : null}
					<div className='flex min-w-0 flex-col gap-[0.2cqw]'>
						<p className='text-[0.85cqw] font-semibold tracking-[0.12em] uppercase' style={{ color: brand.accent }}>
							{t("recap.introKicker")}
						</p>
						<p className='text-[3.3cqw] leading-none font-bold tracking-tight tabular-nums'>{recap.year}</p>
						{profile.username ? <p className='truncate text-[1.05cqw] font-semibold'>@{profile.username}</p> : null}
					</div>
					<dl className='ml-auto flex shrink-0 gap-[2.9cqw]'>
						{stats.map(([value, label, change]) => (
							<div key={label} className='flex flex-col-reverse'>
								<dt className='text-[0.9cqw] text-white/75'>{label}</dt>
								<dd className='text-[2.6cqw] leading-tight font-bold tracking-tight tabular-nums'>
									{value}
									{change ? (
										<span className={cn("ml-[0.4cqw] text-[1cqw] font-semibold tracking-normal", change.startsWith("+") ? "text-emerald-400" : "text-white/65")}>{change}</span>
									) : null}
								</dd>
							</div>
						))}
					</dl>
				</div>
				<div
					className='grid min-h-0 flex-1 gap-[1.05cqw]'
					style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))` }}>
					{kinds.map((kind) => (
						<Tile key={kind}>
							<Body recap={recap} kind={kind} accent={brand.accent} tall={false} locked={false} />
						</Tile>
					))}
					{posters ? (
						<Tile>
							<PosterFan posters={recap.posters} tall />
						</Tile>
					) : null}
				</div>
				<p className='flex items-center gap-[0.5cqw] text-[0.85cqw] text-white/60'>
					<ServiceLogo service={service} className='size-[1.15cqw]' />
					{serviceLabel(service)}
					<LogoMark aria-hidden className='ml-auto size-[1.45cqw] shrink-0 opacity-40' />
				</p>
			</div>
		</div>
	);
}

/** A story card's corners: 4% of its width, for the card and anything that follows its outline (shadow, focus ring). */
export const CARD_RADIUS = "rounded-[4%/2.25%]";

/** One recap card, sized by its container width: story 9:16 or post 4:5. */
export function RecapCard({
	recap,
	kind,
	service,
	profile,
	format = "story",
	rounded = true,
	locked = false,
	className,
}: {
	recap: RecapData;
	kind: RecapKind;
	service: AccountService;
	profile: RecapProfile;
	format?: RecapFormat;
	rounded?: boolean;
	/** before 22 December: the intro with posters and numbers blurred */
	locked?: boolean;
	className?: string;
}): ReactElement {
	const brand = BRAND[service];
	const tall = format === "story";
	return (
		// one mask over the whole card: clipping each layer on its own lets the banner and backdrop bleed at the corners
		<div className={cn("@container w-full", rounded && [CARD_RADIUS, "mask-[linear-gradient(#000,#000)]"], className)}>
			<div
				className={cn(
					"relative isolate flex w-full flex-col gap-[3cqw] overflow-hidden p-[5.5cqw] text-left text-[3.6cqw] text-white",
					format === "story" ? "aspect-9/16" : "aspect-4/5",
				)}
				style={{ background: brand.background } as CSSProperties}>
				<Backdrop recap={recap} kind={kind} tint={brand.tint} />
				{kind === "intro" ? <IntroBanner recap={recap} profile={profile} tall={tall} /> : null}
				<div className='flex items-center justify-between gap-[3cqw] text-[3.4cqw] font-semibold tracking-wide text-white/75'>
					{/* the intro shows the profile bigger, on the banner */}
					{kind === "intro" || !profile.username ? (
						<ServiceLogo service={service} className='size-[6cqw]' />
					) : (
						<span className='flex min-w-0 items-center gap-[2cqw] text-[3.8cqw] tracking-normal text-white'>
							<ProfileAvatar profile={profile} className='size-[9cqw] text-[3.4cqw] ring-1 ring-white/25' />
							<span className='truncate'>@{profile.username}</span>
						</span>
					)}
					<span className={cn("tabular-nums", kind === "intro" && "text-white")}>{recap.year}</span>
				</div>
				{kind === "intro" && profile.username ? (
					<div // the padding is the ring width, so the ring and not the photo sits on the card's left edge
						className={cn("flex items-center gap-[3cqw] pl-[0.8cqw]", tall ? "mt-[13cqw]" : "mt-[4cqw]")}>
						<ProfileAvatar profile={profile} className={cn("ring-[0.8cqw] ring-black/50", tall ? "size-[18cqw] text-[6.4cqw]" : "size-[14cqw] text-[5cqw]")} />
						<span className='min-w-0 truncate text-[5.4cqw] leading-tight font-semibold text-shadow-[0_0.3cqw_1.6cqw_rgb(0_0_0/0.7)]'>{profile.username}</span>
					</div>
				) : null}
				<div className={cn("flex min-h-0 flex-1 flex-col", tall ? "gap-[4cqw]" : "gap-[2.6cqw]")}>
					<Body recap={recap} kind={kind} accent={brand.accent} tall={tall} locked={locked} />
				</div>
				<p className='mt-[3cqw] flex items-center gap-[1.6cqw] text-[3cqw] text-white/60'>
					<ServiceLogo service={service} className='size-[4cqw]' />
					{serviceLabel(service)}
					<LogoMark aria-hidden className='ml-auto size-[6cqw] shrink-0 opacity-40' />
				</p>
			</div>
		</div>
	);
}

export type FanData = NonNullable<RecapData["fan"]>;
export type FanKind = "taste" | "rhythm" | "discovery" | "habits" | "themes";
export const FAN_KINDS: readonly FanKind[] = ["taste", "rhythm", "discovery", "habits", "themes"];

/** A fan insight on Statistics (preview 3A): an app panel, not the recap frame. */
export function FanInsightCard({
	kind,
	fan,
	service,
	onOpen,
}: {
	kind: FanKind;
	fan: FanData;
	service: AccountService;
	onOpen: (title: { id: number; title: string }) => void;
}): ReactElement | null {
	if (fan[kind] == null) {
		return null;
	}
	return (
		<div className='w-full min-w-0 rounded-xl border bg-card text-card-foreground [--u:0.25rem]'>
			<div className='flex h-full flex-col gap-[calc(3*var(--u,1cqw))] p-[calc(5*var(--u,1cqw))] text-left text-[length:calc(3.8*var(--u,1cqw))]'>
				<FanInsightBody kind={kind} fan={fan} accent={BRAND[service].accent} tall={false} panel onOpen={onOpen} />
			</div>
		</div>
	);
}

/** "night owl" and friends, by the hour most episodes start */
function rhythmLabelKey(hour: number) {
	if (hour >= 22 || hour < 5) {
		return "fan.nightOwl" as const;
	}
	if (hour < 11) {
		return "fan.earlyBird" as const;
	}
	return hour < 18 ? ("fan.daytime" as const) : ("fan.evening" as const);
}

/** One fan insight, shared by the recap and Statistics. Sizes are in --u: 1cqw on a recap card (scales with it), fixed on Statistics. */
export function FanInsightBody({
	kind,
	fan,
	accent,
	tall,
	panel = false,
	onOpen,
}: {
	kind: FanKind;
	fan: FanData;
	accent: string;
	tall: boolean;
	/** Statistics: the app's own card colours, compact, no centred hero */
	panel?: boolean;
	/** makes titles open their info page; the recap leaves it out */
	onOpen?: (title: { id: number; title: string }) => void;
}): ReactElement | null {
	const { t, i18n } = useTranslation();
	const ink = panel
		? {
				strong: "text-foreground",
				muted: "text-muted-foreground",
				faint: "text-muted-foreground",
				rule: "border-border",
				track: "bg-muted",
				bar: "bg-muted-foreground/45",
				tile: "bg-muted/60 ring-border",
				chip: "var(--muted)",
			}
		: {
				strong: "text-white",
				muted: "text-white/75",
				faint: "text-white/55",
				rule: "border-white/10",
				track: "bg-white/10",
				bar: "bg-white/30",
				tile: "bg-white/8 ring-white/8",
				chip: "rgb(255 255 255 / 0.08)",
			};
	const center = panel ? "flex flex-col gap-[calc(2*var(--u,1cqw))]" : "my-auto flex flex-col gap-[calc(3*var(--u,1cqw))]";
	const kicker = (text: string) => (
		<p className='text-[length:calc(3.2*var(--u,1cqw))] font-semibold tracking-[0.12em] uppercase' style={{ color: accent }}>
			{text}
		</p>
	);
	const hero = panel ? "text-[length:calc(10*var(--u,1cqw))]" : tall ? "text-[length:calc(22*var(--u,1cqw))]" : "text-[length:calc(16*var(--u,1cqw))]";
	const wordHero = panel ? "text-[length:calc(9*var(--u,1cqw))]" : tall ? "text-[length:calc(12*var(--u,1cqw))]" : "text-[length:calc(10*var(--u,1cqw))]";
	const line = cn("text-pretty", ink.muted);
	switch (kind) {
		case "taste": {
			const taste = fan.taste;
			if (!taste) {
				return null;
			}
			const rows = [...taste.love.slice(0, 2).map((take) => ({ ...take, up: true })), ...taste.hate.slice(0, 2).map((take) => ({ ...take, up: false }))];
			return (
				<>
					<div className={center}>
						{kicker(t("fan.taste"))}
						<Big value={`${taste.mean > 0 ? "+" : taste.mean < 0 ? "−" : "±"}${Math.abs(taste.mean)}`} unit={t("fan.points")} className={hero} />
						<p className={line}>{t(taste.mean >= 0 ? "fan.tasteAbove" : "fan.tasteBelow", { count: taste.rated })}</p>
					</div>
					<ul className='flex flex-col'>
						{rows.map((take) => {
							const row = "flex items-baseline gap-[calc(2*var(--u,1cqw))] py-[calc(1.8*var(--u,1cqw))]";
							const content = (
								<>
									<span aria-hidden className={take.up ? "text-emerald-400" : "text-red-400"}>
										{take.up ? "▲" : "▼"}
									</span>
									<span className='min-w-0 flex-1 truncate'>{take.title}</span>
									<span className={cn("shrink-0 tabular-nums", ink.muted)}>{t("fan.youVsCrowd", { you: take.you, crowd: take.crowd })}</span>
								</>
							);
							return (
								<li key={`${take.up}-${take.id}`} className={cn("border-t", ink.rule)}>
									{onOpen && take.canOpen ? (
										<button
											type='button'
											title={take.title}
											className={cn(
												row,
												"-mx-[calc(2*var(--u,1cqw))] w-[calc(100%+4*var(--u,1cqw))] rounded-md px-[calc(2*var(--u,1cqw))] text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:bg-muted/70",
											)}
											onClick={() => onOpen(take)}>
											{content}
										</button>
									) : (
										<div className={row}>{content}</div>
									)}
								</li>
							);
						})}
					</ul>
				</>
			);
		}
		case "rhythm": {
			const rhythm = fan.rhythm;
			if (!rhythm) {
				return null;
			}
			const peak = Math.max(1, ...rhythm.hours);
			const weekday = weekdayName(i18n.language, rhythm.peakWeekday);
			const hour = hourLabel(i18n.language, rhythm.peakHour);
			return (
				<>
					<div className={center}>
						{kicker(t("fan.rhythm"))}
						<Big value={t(rhythmLabelKey(rhythm.peakHour))} className={cn(wordHero, "text-balance")} />
						<p className={line}>{t("fan.rhythmBody", { hour, weekday })}</p>
					</div>
					<div className='flex flex-col gap-[calc(1.2*var(--u,1cqw))]'>
						<div aria-hidden className={cn("flex items-end", panel ? "h-[calc(14*var(--u,1cqw))]" : tall ? "h-[calc(26*var(--u,1cqw))]" : "h-[calc(18*var(--u,1cqw))]")}>
							{rhythm.hours.map((count, index) => (
								<span
									// biome-ignore lint/suspicious/noArrayIndexKey: the 24 hours of the day
									key={index}
									// the gap is a border: whole pixels, so every gap is equally wide (a cqw gap rounded differently per bar)
									className='min-w-0 flex-1 rounded-t-[calc(1*var(--u,1cqw))] border-x border-transparent bg-clip-padding'
									style={{
										height: `${Math.max(3, (count / peak) * 100)}%`,
										// not `background`: the shorthand resets the clip
										backgroundColor: index === rhythm.peakHour ? accent : panel ? "color-mix(in oklab, var(--muted-foreground) 45%, transparent)" : "rgb(255 255 255 / 0.3)",
									}}
								/>
							))}
						</div>
						<div aria-hidden className={cn("flex justify-between text-[length:calc(2.8*var(--u,1cqw))] tabular-nums", ink.faint)}>
							{[0, 6, 12, 18, 23].map((mark) => (
								<span key={mark}>{mark}</span>
							))}
						</div>
					</div>
					<dl className='grid grid-cols-2 gap-[calc(2*var(--u,1cqw))]'>
						{[
							[t("fan.days", { count: rhythm.streakDays }), t("fan.streak")],
							[t("fan.episodes", { count: rhythm.biggestDay.episodes }), t("fan.biggestDay")],
						].map(([value, label]) => (
							<div
								key={label}
								className={cn(
									"flex flex-col-reverse gap-[calc(0.4*var(--u,1cqw))] rounded-[calc(2*var(--u,1cqw))] px-[calc(2.6*var(--u,1cqw))] py-[calc(1.8*var(--u,1cqw))] ring-1",
									ink.tile,
								)}>
								<dt className={cn("truncate text-[length:calc(2.9*var(--u,1cqw))]", ink.muted)}>{label}</dt>
								<dd className='truncate text-[length:calc(5*var(--u,1cqw))] font-bold tabular-nums'>{value}</dd>
							</div>
						))}
					</dl>
				</>
			);
		}
		case "discovery": {
			const discovery = fan.discovery;
			if (!discovery) {
				return null;
			}
			const largest = Math.max(1, ...discovery.eras.map((era) => era.count));
			return (
				<>
					<div className={center}>
						{kicker(t("fan.discovery"))}
						<Big value={`${discovery.simulcastShare}%`} className={hero} />
						<p className={line}>{t("fan.simulcastBody", { count: discovery.simulcast, total: discovery.dated })}</p>
					</div>
					{discovery.eras.length > 1 ? (
						<div aria-hidden className={cn("flex items-end", panel ? "h-[calc(16*var(--u,1cqw))]" : tall ? "h-[calc(30*var(--u,1cqw))]" : "h-[calc(20*var(--u,1cqw))]")}>
							{discovery.eras.map((era) => (
								<div key={era.from} className='flex h-full flex-1 flex-col items-center justify-end gap-[calc(0.8*var(--u,1cqw))]'>
									<span
										className={cn("w-full rounded-t-[calc(1.2*var(--u,1cqw))] border-x-2 border-transparent bg-clip-padding", ink.bar)}
										style={{ height: `${Math.max(3, (era.count / largest) * 100)}%` }}
									/>
									<span className={cn("text-[length:calc(2.8*var(--u,1cqw))] tabular-nums", ink.faint)}>{`'${String(era.from).slice(2)}`}</span>
								</div>
							))}
						</div>
					) : null}
					{discovery.obscure ? (
						<p className={ink.muted}>
							{t("fan.obscure")} <b className={ink.strong}>{discovery.obscure.title}</b> · {t("fan.members", { count: discovery.obscure.popularity })}
						</p>
					) : null}
				</>
			);
		}
		case "habits": {
			const habits = fan.habits;
			if (!habits) {
				return null;
			}
			const days = Math.round(habits.backlogHours / 24);
			const largest = Math.max(1, ...habits.dropped.map((drop) => drop.rate));
			return (
				<>
					<div className={center}>
						{kicker(t("fan.habits"))}
						<Big value={days.toLocaleString()} unit={t("fan.backlogUnit", { count: days })} className={hero} />
						<p className={line}>{t("fan.backlogBody", { count: habits.backlogTitles })}</p>
						{habits.rewatched[0] ? (
							<p className={ink.muted}>
								{t("fan.comfort")} <b className={ink.strong}>{habits.rewatched[0].title}</b> ×{habits.rewatched[0].times}
							</p>
						) : null}
					</div>
					{habits.dropped.length > 0 ? (
						<div className='flex flex-col gap-[calc(1.6*var(--u,1cqw))]'>
							<p className={cn("text-[length:calc(2.9*var(--u,1cqw))] font-semibold tracking-[0.1em] uppercase", ink.muted)}>{t("fan.mostDropped")}</p>
							{habits.dropped.map((drop) => (
								<div key={drop.genre} className='flex items-center gap-[calc(2*var(--u,1cqw))]'>
									<span className='w-[calc(26*var(--u,1cqw))] truncate'>{genreLabel(drop.genre)}</span>
									<span className={cn("h-[calc(1.6*var(--u,1cqw))] flex-1 overflow-hidden rounded-full", ink.track)}>
										<span className={cn("block h-full rounded-full", ink.bar)} style={{ width: `${(drop.rate / largest) * 100}%` }} />
									</span>
									<b className='w-[calc(9*var(--u,1cqw))] text-right tabular-nums'>{drop.rate}%</b>
								</div>
							))}
						</div>
					) : null}
				</>
			);
		}
		case "themes": {
			const themes = fan.themes;
			if (!themes) {
				return null;
			}
			return (
				<>
					<div className={center}>
						{kicker(t("fan.themes"))}
						<Big value={themes.tags[0]?.name} className={cn(wordHero, "text-balance")} />
						<p className={line}>{t("fan.themesBody")}</p>
					</div>
					<ul className='flex flex-wrap gap-[calc(1.6*var(--u,1cqw))]'>
						{themes.tags.map((tag, index) => (
							<li
								key={tag.name}
								className={cn("rounded-full px-[calc(2.6*var(--u,1cqw))] py-[calc(1*var(--u,1cqw))] ring-1", panel ? "ring-border" : "ring-white/15")}
								style={index === 0 ? { background: accent, color: "#fff" } : { background: ink.chip }}>
								{tag.name} <span className={cn("tabular-nums", index === 0 ? "text-white/75" : ink.faint)}>{tag.count}</span>
							</li>
						))}
					</ul>
				</>
			);
		}
	}
}

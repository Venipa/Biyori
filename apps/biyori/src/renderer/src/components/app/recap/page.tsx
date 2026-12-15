import { useTranslation } from "@biyori/translations/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon, PlayIcon } from "lucide-react";
import { type ReactElement, useRef } from "react";
import { RecapCard } from "@/mainview/components/app/recap/recap-card";
import { RecapStory } from "@/mainview/components/app/recap/recap-story";
import { ImportFullHistoryButton } from "@/mainview/components/app/settings/service-prefs-card";
import { HistoryImportProgress, importBusy, useHistoryImportStatus } from "@/mainview/components/app/shared/history-import-progress";
import { type AccountService, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Alert, AlertDescription, AlertTitle } from "@/mainview/components/ui/alert";
import { Button } from "@/mainview/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyTitle } from "@/mainview/components/ui/empty";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { trpc } from "@/mainview/trpc";

const CARD_SECONDS = 7;

/** Launcher for the story: years, the History gap hint and Play; play=true in the URL opens the story right away. */
export function RecapPage({ year, play }: { year?: number; play: boolean }): ReactElement {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const query = trpc.recap.get.useQuery(year === undefined ? undefined : { year });
	const accounts = trpc.account.list.useQuery().data ?? [];
	const data = query.data;
	const recap = data?.recap ?? null;
	const service = (data?.service ?? "anilist") as AccountService;
	const username = accounts.find((account) => account.active)?.username ?? "";
	// History reaches the month card only when it covers the whole year; AniList can import the rest
	const showHint = recap !== null && service === "anilist" && recap.monthsFrom === "list";
	const setPlay = (next: boolean) => void navigate({ to: "/app/recap", search: { year, play: next || undefined }, replace: true });
	const hours = recap ? Math.round(recap.minutes / 60) : 0;
	const playRef = useRef<HTMLButtonElement>(null);
	const importStatus = useHistoryImportStatus();
	// the import walks back from today: it only changes this year's months until it gets past 1 January
	const importAffects =
		recap !== null &&
		service === "anilist" &&
		(importBusy(importStatus) || importStatus?.phase === "error") &&
		(importStatus?.reachedAt == null || importStatus.reachedAt > new Date(recap.year, 0, 1).getTime() / 1000);

	return (
		<div className='flex h-full min-h-0 flex-col'>
			<div className='flex h-10 shrink-0 items-center gap-2 border-b bg-card px-4'>
				<Button type='button' variant='ghost' size='icon-xs' aria-label={t("nav.statistics")} render={<Link to='/app/statistics' />}>
					<ChevronLeftIcon />
				</Button>
				<span className='truncate text-sm font-medium'>{recap ? t("recap.pageTitle", { year: recap.year }) : t("recap.open")}</span>
				<div className='ml-auto flex items-center gap-1'>
					{(data?.years ?? []).slice(0, 6).map((option) => (
						<Button
							key={option}
							size='xs'
							variant={option === recap?.year ? "secondary" : "ghost"}
							aria-pressed={option === recap?.year}
							onClick={() => void navigate({ to: "/app/recap", search: { year: option } })}>
							{option}
						</Button>
					))}
				</div>
			</div>
			<ScrollArea gutter={false} className='min-h-0 flex-1' viewportClassName='px-6 py-8 sm:px-10'>
				<div className='mx-auto flex min-h-full w-full max-w-4xl flex-col justify-center gap-8'>
					{query.isPending ? (
						<section className='flex flex-col items-center gap-8 sm:flex-row sm:gap-10' aria-busy='true' aria-label={t("recap.open")}>
							<Skeleton className='aspect-9/16 w-40 shrink-0 rounded-[0.52rem] sm:w-52' />
							<div className='flex w-full flex-1 flex-col gap-6'>
								<div className='flex flex-col gap-2'>
									<Skeleton className='h-8 w-48' />
									<Skeleton className='h-4 w-72 max-w-full' />
								</div>
								<div className='grid grid-cols-2 gap-2 lg:grid-cols-4'>
									{[0, 1, 2, 3].map((tile) => (
										<Skeleton key={tile} className='h-16' />
									))}
								</div>
								<Skeleton className='h-10 w-44' />
							</div>
						</section>
					) : query.isError ? (
						<Empty>
							<EmptyTitle>{t("recap.loadFailed")}</EmptyTitle>
							<EmptyDescription>{query.error.message}</EmptyDescription>
							<EmptyContent>
								<Button size='sm' variant='outline' loading={query.isRefetching} onClick={() => void query.refetch()}>
									{t("errorBoundary.retry")}
								</Button>
							</EmptyContent>
						</Empty>
					) : recap ? (
						<>
							<section className='flex flex-col items-center gap-8 sm:flex-row sm:gap-10'>
								<button
									type='button'
									aria-label={t("recap.play", { year: recap.year })}
									className='group relative w-40 shrink-0 sm:w-52 rounded-[0.52rem] shadow-[0_16px_40px_-12px_rgb(0_0_0/0.7)] transition-transform duration-200 ease-out outline-none hover:-translate-y-1 focus-visible:ring-3 focus-visible:ring-ring/60'
									onClick={() => setPlay(true)}>
									<RecapCard recap={recap} kind='intro' service={service} username={username} />
									<span className='absolute inset-0 grid place-items-center rounded-[inherit] bg-black/0 transition-colors duration-200 group-hover:bg-black/25'>
										<span className='grid size-12 scale-90 place-items-center rounded-full bg-white text-black opacity-0 shadow-lg transition-[opacity,scale] duration-200 ease-out group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100'>
											<PlayIcon className='size-5 translate-x-px fill-current' aria-hidden />
										</span>
									</span>
								</button>
								<div className='flex w-full min-w-0 flex-1 flex-col gap-6'>
									<div className='flex flex-col gap-1.5'>
										<h1 className='text-3xl font-bold tracking-tight tabular-nums'>{t("recap.pageTitle", { year: recap.year })}</h1>
										<p className='text-sm text-pretty text-muted-foreground'>
											{t("recap.launcherBody", { count: recap.cards.length, seconds: recap.cards.length * CARD_SECONDS })}
										</p>
									</div>
									<dl className='grid grid-cols-2 gap-2 lg:grid-cols-4'>
										{[
											[recap.titles.toLocaleString(), t("recap.titlesFinished", { count: recap.titles })],
											[recap.episodes.toLocaleString(), t("recap.episodes")],
											[hours.toLocaleString(), t("recap.hoursUnit", { count: hours })],
											[recap.meanScore === null ? "–" : String(recap.meanScore), t("recap.meanScore")],
										].map(([value, label]) => (
											<div key={label} className='flex flex-col-reverse gap-0.5 rounded-lg border bg-card px-3 py-2.5'>
												<dt className='truncate text-xs text-muted-foreground'>{label}</dt>
												<dd className='text-xl font-semibold tabular-nums'>{value}</dd>
											</div>
										))}
									</dl>
									<div>
										<Button ref={playRef} size='lg' shape='pill' onClick={() => setPlay(true)}>
											<PlayIcon data-icon='inline-start' />
											{t("recap.play", { year: recap.year })}
										</Button>
									</div>
								</div>
							</section>
							{importAffects ? <HistoryImportProgress note={t("recap.importNote")} /> : null}
							{showHint && !importAffects ? (
								<Alert>
									<AlertTitle>
										{data?.historyStart ? t("recap.historyFrom", { date: new Date(data.historyStart).toLocaleDateString(i18n.language) }) : t("recap.historyEmpty")}
									</AlertTitle>
									<AlertDescription className='flex flex-wrap items-center gap-x-3 gap-y-2'>
										<span>{t("recap.historyHint", { service: serviceLabel(service) })}</span>
										<ImportFullHistoryButton label={serviceLabel(service)} />
									</AlertDescription>
								</Alert>
							) : null}
							<RecapStory recap={recap} service={service} username={username} open={play} onOpenChange={setPlay} returnFocus={playRef} />
						</>
					) : (
						<Empty>
							<EmptyTitle>{t("recap.emptyTitle")}</EmptyTitle>
							<EmptyDescription>{t("recap.emptyBody")}</EmptyDescription>
						</Empty>
					)}
				</div>
			</ScrollArea>
		</div>
	);
}

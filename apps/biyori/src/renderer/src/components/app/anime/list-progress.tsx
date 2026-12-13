import { useTranslation } from "@biyori/translations/react";
import { InfoIcon } from "lucide-react";
import type { CSSProperties } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";
import { EPISODE_DOTS_MAX, type EpisodeDot, episodeDots, listProgressLabel, listProgressLayout, readyEpisodeCount } from "@/mainview/lib/list-progress";
import { cn } from "@/mainview/lib/utils";
import type { ListStatus } from "@/shared/list";

type AnimeListProgressProps = {
	watched: number;
	total: number;
	available: number;
	aired: number;
	finished: boolean;
	status: ListStatus;
	libraryEpisodes?: number[];
};

function watchedBarClass(status: ListStatus): string {
	if (status === "Completed") {
		return "bg-primary";
	}
	if (status === "On hold") {
		return "bg-chart-3";
	}
	if (status === "Dropped") {
		return "bg-destructive";
	}
	if (status === "Plan to watch") {
		return "bg-muted-foreground/40";
	}
	return "bg-success";
}

// library = a brighter green than watched, aired-but-unwatched = faint red, not aired = the track
const LIBRARY_CLASS = "bg-success brightness-150";
const AIRED_CLASS = "bg-destructive/35";
const FUTURE_CLASS = "bg-muted";

function dotClass(dot: EpisodeDot, status: ListStatus): string {
	if (dot === "watched") {
		return watchedBarClass(status);
	}
	return dot === "library" ? LIBRARY_CLASS : dot === "aired" ? AIRED_CLASS : FUTURE_CLASS;
}

/** Numbers first; under them one square per episode for short shows, or a slim bar for long ones. */
export function AnimeListProgress({ watched, total, available, aired, finished, status, libraryEpisodes }: AnimeListProgressProps) {
	const layout = listProgressLayout({ watched, total, available, aired, finished });
	const label = listProgressLabel(watched, total);
	const invalid = total > 0 && watched > total;
	const completedShort = status === "Completed" && total > 0 && watched < total;
	const dots = episodeDots({ watched, total, aired, finished, libraryEpisodes });
	const ready = readyEpisodeCount(watched, libraryEpisodes);

	return (
		<div className='flex min-w-0 flex-col gap-0.5'>
			<span className={cn("text-xs tabular-nums", ready > 0 && "text-primary")}>
				<span className={cn(watched <= 0 ? "text-muted-foreground" : invalid || completedShort ? "text-primary" : undefined)}>{label.watched}</span>
				<span className='px-0.5 text-muted-foreground'>/</span>
				<span className={total > 0 ? undefined : "text-muted-foreground"}>{label.total}</span>
				{ready > 0 ? <span className='ml-1 text-success brightness-150'>+{ready}</span> : null}
			</span>
			{dots ? (
				<span className='flex gap-px' aria-hidden>
					{dots.map((dot, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: one square per episode, the index is the episode
						<span key={index} className={cn("size-[5px] shrink-0 rounded-[1px]", dotClass(dot, status))} />
					))}
				</span>
			) : (
				<span
					aria-hidden
					className='relative h-[3px] w-full overflow-hidden rounded-full bg-muted'
					style={
						{
							"--aired": `${layout.aired * 100}%`,
							"--watched": `${layout.watched * 100}%`,
							"--available-start": `${layout.availableStart * 100}%`,
							"--available-width": `${Math.max(0, layout.availableEnd - Math.max(layout.availableStart, layout.watched)) * 100}%`,
							"--available-left": `${Math.max(layout.availableStart, layout.watched) * 100}%`,
						} as CSSProperties
					}>
					<span className={cn("absolute inset-y-0 left-0 w-(--aired)", AIRED_CLASS)} />
					<span className={cn("absolute inset-y-0 left-0 w-(--watched)", watchedBarClass(status))} />
					<span className={cn("absolute inset-y-0 left-(--available-left) w-(--available-width)", LIBRARY_CLASS)} />
				</span>
			)}
		</div>
	);
}

/** "i" next to the Progress header: a worked example of one row, then what +N and long shows mean. */
export function AnimeListProgressLegend() {
	const { t } = useTranslation();
	// 3 / 13 with episodes 4-5 in the library and 6-9 aired
	const sample: EpisodeDot[] = Array.from({ length: 13 }, (_, index) => (index < 3 ? "watched" : index < 5 ? "library" : index < 9 ? "aired" : "future"));
	const range = (dot: EpisodeDot, text: string) => (
		<span className='flex items-center gap-1.5'>
			<span className={cn("size-2 shrink-0 rounded-[2px]", dotClass(dot, "Currently watching"))} />
			{text}
		</span>
	);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<span
						role='img'
						aria-label={t("list.progressLegend.title")}
						className='inline-flex text-muted-foreground hover:text-foreground'
						onClick={(event) => {
							// the header button sorts; the icon only explains
							event.stopPropagation();
						}}
					/>
				}>
				<InfoIcon className='size-3.5' />
			</TooltipTrigger>
			{/* portal clicks still bubble to the header's sort button through the React tree */}
			<TooltipContent
				side='bottom'
				className='flex-col items-start gap-1'
				onClick={(event) => {
					event.stopPropagation();
				}}>
				<span className='font-medium'>{t("list.progressLegend.title")}</span>
				<span className='tabular-nums'>
					3<span className='px-0.5 text-muted-foreground'>/</span>13<span className='ml-1 text-success brightness-150'>+2</span>
				</span>
				<span className='flex gap-px' aria-hidden>
					{sample.map((dot, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed sample, one square per episode
						<span key={index} className={cn("size-[5px] shrink-0 rounded-[1px]", dotClass(dot, "Currently watching"))} />
					))}
				</span>
				{range("watched", t("list.progressLegend.watched"))}
				{range("library", t("list.progressLegend.library"))}
				{range("aired", t("list.progressLegend.aired"))}
				{range("future", t("list.progressLegend.future"))}
				<span className='text-muted-foreground'>{t("list.progressLegend.ready")}</span>
				<span className='text-muted-foreground'>{t("list.progressLegend.long", { count: EPISODE_DOTS_MAX })}</span>
			</TooltipContent>
		</Tooltip>
	);
}

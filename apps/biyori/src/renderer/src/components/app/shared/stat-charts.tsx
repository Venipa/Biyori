import { useTranslation } from "@biyori/translations/react";
import { listStatusLabel } from "@/mainview/components/app/anime/list-action";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/mainview/components/ui/tooltip";

// colour follows the status, never its rank (validated: dataviz validate_palette, light + dark)
const STATUS_ORDER = ["Currently watching", "Completed", "On hold", "Dropped", "Plan to watch"] as const;
const STATUS_VAR: Record<string, string> = Object.fromEntries(STATUS_ORDER.map((status, index) => [status, `var(--stat-${index + 1})`]));
const compact = new Intl.NumberFormat(undefined, { notation: "compact" });

export function StatusBar({ items }: { items: { label: string; count: number }[] }) {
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
				aria-label={shown.map((item) => t("statistics.pieSlice", { replace: { label: listStatusLabel(item.label), count: item.count.toLocaleString() } })).join(", ")}>
				{shown.map((item) => (
					<Tooltip key={item.label}>
						<TooltipTrigger
							render={<span />}
							className='h-full min-w-1 first:rounded-l-sm last:rounded-r-sm hover:brightness-110'
							style={{ width: `${(item.count / total) * 100}%`, background: STATUS_VAR[item.label] ?? "var(--muted-foreground)" }}
						/>
						<TooltipContent>
							{listStatusLabel(item.label)}: {item.count.toLocaleString()} ({share(item.count)}%)
						</TooltipContent>
					</Tooltip>
				))}
			</div>
			<ul className='flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground'>
				{shown.map((item) => (
					<li key={item.label} className='flex items-center gap-1.5'>
						<span className='size-2 rounded-[2px]' style={{ background: STATUS_VAR[item.label] ?? "var(--muted-foreground)" }} />
						{listStatusLabel(item.label)}
						<span className='font-semibold text-foreground tabular-nums'>{item.count.toLocaleString()}</span>
						<span className='tabular-nums'>{share(item.count)}%</span>
					</li>
				))}
			</ul>
		</div>
	);
}

/** `mean` 0 hides the mean mark. */
export function ScoreHistogram({ buckets, mean }: { buckets: { score: number; count: number; ratio: number }[]; mean: number }) {
	const { t } = useTranslation();
	const first = buckets[0]?.score ?? 0;
	const last = buckets.at(-1)?.score ?? 0;
	// mean sits between column centres; buckets are evenly spaced scores
	const step = first === last ? 0 : (first - mean) / (first - last);
	const meanLeft = buckets.length > 1 && mean > 0 && step >= 0 && step <= 1 ? ((step * (buckets.length - 1) + 0.5) / buckets.length) * 100 : null;
	return (
		<div className='relative flex min-h-40 flex-1 items-end gap-1.5 pt-5'>
			{buckets.map((bucket) => {
				const label = t("statistics.scoreBucket", { replace: { score: bucket.score, count: bucket.count.toLocaleString() } });
				return (
					<div key={bucket.score} className='flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1'>
						{/* the bar's percentage counts only the space the numbers leave: otherwise the tallest bars are squeezed to one height */}
						<div className='flex min-h-0 w-full flex-1 flex-col justify-end pt-5'>
							<div className='relative' style={{ height: `${Math.max(bucket.ratio * 100, 3)}%` }}>
								<span className='absolute inset-x-0 bottom-full pb-1 text-center text-[0.625rem] tabular-nums text-muted-foreground'>
									{bucket.count > 0 ? compact.format(bucket.count) : ""}
								</span>
								<div role='img' title={label} aria-label={label} className={`size-full rounded-t-sm ${bucket.count > 0 ? "bg-(--stat-bar) hover:brightness-110" : "bg-muted"}`} />
							</div>
						</div>
						<span className='text-xs tabular-nums text-muted-foreground'>{bucket.score}</span>
					</div>
				);
			})}
			{meanLeft === null ? null : (
				<div className='pointer-events-none absolute top-0 bottom-5 border-l border-dashed border-foreground/45' style={{ left: `${meanLeft}%` }}>
					<span className='absolute top-0 left-1 text-[0.625rem] whitespace-nowrap'>{t("statistics.meanMark", { value: mean.toFixed(2) })}</span>
				</div>
			)}
		</div>
	);
}

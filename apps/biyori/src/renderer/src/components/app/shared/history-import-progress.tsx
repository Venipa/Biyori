import { useTranslation } from "@biyori/translations/react";
import { Link } from "@tanstack/react-router";
import type { inferRouterOutputs } from "@trpc/server";
import { CircleAlertIcon } from "lucide-react";
import { type ReactElement, useEffect, useRef } from "react";
import { Button } from "@/mainview/components/ui/button";
import { Progress } from "@/mainview/components/ui/progress";
import { Spinner } from "@/mainview/components/ui/spinner";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";
import type { AppRouter } from "@/shared/app-router";

type Status = inferRouterOutputs<AppRouter>["history"]["importStatus"];

export function useHistoryImportStatus(): Status | undefined {
	return trpc.history.importStatus.useQuery(undefined, {
		refetchInterval: (query) => (query.state.data?.phase === "running" || query.state.data?.phase === "waiting" ? 2_000 : 30_000),
	}).data;
}

export const importBusy = (status: Status | undefined): boolean => status?.phase === "running" || status?.phase === "waiting";

/** 0-100 by how far back in time the full walk got, between now and the account's creation; null when it can't tell */
export function importPercent(status: Status | undefined): number | null {
	if (!status?.reachedAt || !status.accountSince) {
		return null;
	}
	const now = Date.now() / 1000;
	const span = now - status.accountSince;
	return span > 0 ? Math.max(0, Math.min(99, Math.round(((now - status.reachedAt) / span) * 100))) : null;
}

const monthYear = (unix: number, language: string) => new Date(unix * 1000).toLocaleDateString(language, { month: "short", year: "numeric" });

/** The AniList history import while it runs, waits or failed (with Retry); nothing otherwise. Shared by History, Settings and the recap. */
export function HistoryImportProgress({ note, className }: { note?: string; className?: string }): ReactElement | null {
	const { t, i18n } = useTranslation();
	const status = useHistoryImportStatus();
	const retry = trpc.history.importRetry.useMutation();
	if (!status || (!importBusy(status) && status.phase !== "error")) {
		return null;
	}
	const percent = importPercent(status);
	const reached = status.reachedAt ? monthYear(status.reachedAt, i18n.language) : null;
	if (status.phase === "error") {
		return (
			<div role='status' className={cn("flex flex-col gap-2 rounded-lg border bg-card px-3 py-2.5 text-sm", className)}>
				<div className='flex items-center gap-2 font-medium'>
					<CircleAlertIcon className='size-4 text-destructive' aria-hidden />
					{t("historyImport.failedTitle")}
				</div>
				<p className='text-xs text-pretty text-muted-foreground'>
					{t("historyImport.episodes", { count: status.imported })}
					{status.error ? ` · ${status.error}` : ""}
				</p>
				<div>
					<Button size='sm' variant='outline' loading={retry.isPending} onClick={() => retry.mutate()}>
						{t("historyImport.retry")}
					</Button>
				</div>
			</div>
		);
	}
	const secondsLeft = status.waitUntil ? Math.max(0, Math.ceil((status.waitUntil - Date.now()) / 1000)) : null;
	return (
		<div role='status' className={cn("flex flex-col gap-2 rounded-lg border bg-card px-3 py-2.5 text-sm", className)}>
			<div className='flex items-center gap-2 font-medium'>
				<Spinner size='sm' aria-hidden />
				{t("historyImport.title")}
				{percent === null ? null : <span className='ml-auto text-xs text-muted-foreground tabular-nums'>{percent}%</span>}
			</div>
			{percent === null ? null : <Progress value={percent} aria-label={t("historyImport.title")} />}
			<p className='text-xs text-pretty text-muted-foreground tabular-nums'>
				{[reached ? t("historyImport.backTo", { date: reached }) : null, t("historyImport.episodes", { count: status.imported }), t("historyImport.background")]
					.filter(Boolean)
					.join(" · ")}
			</p>
			{secondsLeft !== null ? (
				<p className='text-xs text-amber-400 tabular-nums'>{t("historyImport.waiting", { seconds: secondsLeft })}</p>
			) : note ? (
				<p className='text-xs text-muted-foreground'>{note}</p>
			) : null}
		</div>
	);
}

/** Status-bar chip while the import runs or failed; links to History. Also refreshes History and the recap when a run ends. */
export function HistoryImportChip(): ReactElement | null {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const status = useHistoryImportStatus();
	const busy = importBusy(status);
	const wasBusy = useRef(false);
	useEffect(() => {
		// rows land in bulk; show them (and the recap months built from them) once the run is over
		if (wasBusy.current && !busy) {
			void utils.history.invalidate();
			void utils.recap.invalidate();
		}
		wasBusy.current = busy;
	}, [busy, utils]);
	if (!busy && status?.phase !== "error") {
		return null;
	}
	const percent = importPercent(status);
	const failed = status?.phase === "error";
	return (
		<Link
			to='/app/history'
			className={cn(
				"flex shrink-0 items-center gap-1.5 border-l px-2 hover:bg-muted focus-visible:outline-1 focus-visible:outline-ring",
				failed ? "text-destructive" : "text-muted-foreground",
			)}>
			{failed ? (
				<CircleAlertIcon className='size-3' aria-hidden />
			) : (
				<span
					aria-hidden
					className='size-3 rounded-full'
					style={{ background: `conic-gradient(var(--primary) 0 ${percent ?? 15}%, color-mix(in oklab, var(--muted-foreground) 35%, transparent) ${percent ?? 15}%)` }}
				/>
			)}
			<span className='tabular-nums'>{failed ? t("historyImport.chipFailed") : percent === null ? t("historyImport.chip") : t("historyImport.chipPercent", { percent })}</span>
		</Link>
	);
}

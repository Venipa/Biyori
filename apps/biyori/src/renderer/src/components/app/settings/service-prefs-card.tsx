import { useTranslation } from "@biyori/translations/react";
import { RotateCcwIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { type PrefDiff, prefDiffs, prefsPatch } from "@/lib/service-prefs";
import { HistoryImportProgress } from "@/mainview/components/app/shared/history-import-progress";
import { type AccountService, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/mainview/components/ui/alert-dialog";
import { Badge } from "@/mainview/components/ui/badge";
import { Button } from "@/mainview/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/mainview/components/ui/card";
import { trpc } from "@/mainview/trpc";

/** Text for one preference value, shared with the first-login dialog. */
export function usePrefValueLabel() {
	const { t } = useTranslation();
	return (key: PrefDiff["key"], value: string | boolean | null | undefined): string => {
		if (value == null) {
			return t("settings.services.prefsUnknown");
		}
		if (key === "showAdult") {
			return value ? t("settings.services.prefsShown") : t("settings.services.prefsHidden");
		}
		return value === "English" ? t("settings.application.english") : value === "Native" ? t("settings.application.native") : t("settings.application.romaji");
	};
}

/** Starts the full AniList history import after a confirm: AniList's protection mode can stretch it to a long time. Once chosen it reads "Import again": the walk restarts from today and skips episodes it already has. */
export function ImportFullHistoryButton({ label }: { label: string }): ReactNode {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const status = trpc.history.importStatus.useQuery().data;
	const importFull = trpc.history.importFull.useMutation({
		onSuccess: () => {
			void utils.history.invalidate();
		},
	});
	const again = status?.fullHistory === true;
	// AlertDialogAction is a plain button: the dialog closes itself only through Cancel
	const [open, setOpen] = useState(false);
	const busy = status?.phase === "running" || status?.phase === "waiting";
	return (
		<AlertDialog open={open} onOpenChange={setOpen}>
			<AlertDialogTrigger render={<Button type='button' variant='outline' size='sm' loading={importFull.isPending} disabled={busy} />}>
				{again ? t("settings.services.historyImportAgain") : t("settings.services.historyImportFull")}
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{t("settings.services.historyImportConfirmTitle", { service: label })}</AlertDialogTitle>
					<AlertDialogDescription render={<div />} className='flex flex-col gap-2'>
						<p>{t("settings.services.historyImportConfirmRead", { service: label })}</p>
						<p>{t("settings.services.historyImportConfirmSlow", { service: label })}</p>
						<p>{t("settings.services.historyImportConfirmBackground")}</p>
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
					<AlertDialogAction
						variant='destructive'
						onClick={() => {
							setOpen(false);
							importFull.mutate();
						}}>
						{t("settings.services.historyImportConfirm")}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

/** AniList: History starts at last week unless the user asks for everything; the full import can start any time. */
function HistoryImportRow({ label, row }: { label: string; row: (key: string, name: string, value: string, hint: string, action?: ReactNode) => ReactNode }) {
	const { t } = useTranslation();
	const status = trpc.history.importStatus.useQuery().data;
	return (
		<>
			{row(
				"history",
				t("settings.services.historyRow"),
				status?.fullHistory ? t("settings.services.historyFull") : t("settings.services.historyRecent"),
				status?.fullHistory ? t("settings.services.historyRowHintFull") : t("settings.services.historyRowHint"),
				<ImportFullHistoryButton label={label} />,
			)}
			<HistoryImportProgress className='mb-2.5' />
		</>
	);
}

/** Service settings next to Biyori's, with a per-row take-over and a reset-all. Score format is read-only: Biyori always scores the service's way. */
export function ServicePrefsCard({ service, scoreLabel }: { service: AccountService; scoreLabel: string }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const label = serviceLabel(service);
	const valueLabel = usePrefValueLabel();
	const prefsQuery = trpc.account.servicePrefs.useQuery();
	const settings = trpc.settings.get.useQuery().data;
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (next) => {
			utils.settings.get.setData(undefined, next);
		},
	});
	const prefs = prefsQuery.data?.prefs ?? null;
	const diffs = settings ? prefDiffs(prefs, settings) : [];
	const diffOf = (key: PrefDiff["key"]) => diffs.find((diff) => diff.key === key);
	const apply = (list: PrefDiff[]) => {
		void setSettings.mutateAsync(prefsPatch(list));
	};
	const shares = service !== "myanimelist";
	const kitsuRating =
		prefs?.ratingSystem === "simple"
			? t("settings.services.kitsuRatingSimple")
			: prefs?.ratingSystem === "regular"
				? t("settings.services.kitsuRatingRegular")
				: t("settings.services.kitsuRatingAdvanced");
	const scoreService = service === "kitsu" && prefs?.ratingSystem ? kitsuRating : scoreLabel;

	function row(key: string, name: string, value: string, hint: string, action?: ReactNode) {
		return (
			<div key={key} className='flex items-center gap-3 border-t py-2.5'>
				<div className='min-w-0 flex-1'>
					<p>{name}</p>
					{hint ? <p className='text-xs text-muted-foreground'>{hint}</p> : null}
				</div>
				<Badge variant='outline'>{value}</Badge>
				{action}
			</div>
		);
	}

	function prefRow(key: PrefDiff["key"], name: string, serviceValue: string | boolean | null | undefined, biyoriValue: string | boolean) {
		const diff = diffOf(key);
		const hint =
			serviceValue == null
				? ""
				: diff
					? t("settings.services.prefsServiceUses", { service: label, value: valueLabel(key, serviceValue) })
					: t("settings.services.prefsSameAs", { service: label });
		const action = diff ? (
			<Button type='button' variant='outline' size='sm' disabled={setSettings.isPending} onClick={() => apply([diff])}>
				{t("settings.services.prefsUseValue", { value: valueLabel(key, serviceValue) })}
			</Button>
		) : null;
		return row(key, name, valueLabel(key, biyoriValue), hint, action);
	}

	return (
		<Card>
			<CardHeader className='flex flex-row items-start gap-3'>
				<div className='flex min-w-0 flex-1 flex-col gap-1'>
					<CardTitle>{t("settings.services.displayTitle", { service: label })}</CardTitle>
					<CardDescription>
						{shares
							? prefs
								? t("settings.services.displayDescription", { service: label })
								: t("settings.services.prefsNotRead", { service: label })
							: t("settings.services.prefsNone", { service: label })}
					</CardDescription>
				</div>
				{diffs.length > 0 ? (
					<Button type='button' variant='outline' size='sm' loading={setSettings.isPending} onClick={() => apply(diffs)}>
						<RotateCcwIcon data-icon='inline-start' />
						{t("settings.services.prefsResetAll", { service: label })}
					</Button>
				) : null}
			</CardHeader>
			<CardContent>
				{shares && settings ? prefRow("titleLanguage", t("settings.application.titleLanguage"), prefs?.titleLanguage, settings.titleLanguage) : null}
				{shares && settings ? prefRow("showAdult", t("settings.services.prefsAdult"), prefs?.showAdult, settings.showAdult) : null}
				{row("scoreFormat", t("settings.services.scoreFormat"), scoreService, t("settings.services.prefsScoreFollows", { service: label }))}
				{service === "anilist" ? <HistoryImportRow label={label} row={row} /> : null}
			</CardContent>
		</Card>
	);
}

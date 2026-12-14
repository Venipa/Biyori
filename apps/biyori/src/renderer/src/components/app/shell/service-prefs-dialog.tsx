import { useTranslation } from "@biyori/translations/react";
import { useEffect, useId, useRef, useState } from "react";
import { type PrefDiff, prefDiffs, prefsPatch } from "@/lib/service-prefs";
import { usePrefValueLabel } from "@/mainview/components/app/settings/service-prefs-card";
import { serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/mainview/components/ui/dialog";
import { trpc } from "@/mainview/trpc";

/** Once per account, after its settings were first read: offer the ones that differ from Biyori, nothing ticked. */
export function ServicePrefsDialog() {
	const { t } = useTranslation();
	const id = useId();
	const utils = trpc.useUtils();
	const valueLabel = usePrefValueLabel();
	const data = trpc.account.servicePrefs.useQuery().data;
	const settings = trpc.settings.get.useQuery().data;
	const [picked, setPicked] = useState<PrefDiff["key"][]>([]);
	const markOffered = trpc.account.markPrefsOffered.useMutation({
		onSuccess: () => {
			void utils.account.servicePrefs.invalidate();
		},
	});
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (next) => {
			utils.settings.get.setData(undefined, next);
		},
	});
	const importFull = trpc.history.importFull.useMutation({
		onSuccess: () => {
			void utils.history.invalidate();
		},
	});
	const [fullHistory, setFullHistory] = useState(false);
	const diffs = data && settings ? prefDiffs(data.prefs, settings) : [];
	const pending = Boolean(data?.prefs && !data.offered && settings);
	// AniList always asks: its past watch activity can fill History
	const asksHistory = data?.service === "anilist";
	const marked = useRef(false);
	// nothing differs and nothing else to ask: the account counts as asked
	useEffect(() => {
		if (pending && diffs.length === 0 && !asksHistory && !marked.current) {
			marked.current = true;
			markOffered.mutate();
		}
	}, [pending, diffs.length, asksHistory, markOffered]);

	if (!data || !pending || (diffs.length === 0 && !asksHistory)) {
		return null;
	}
	const label = serviceLabel(data.service);

	/** closed: settings and history stay as they are; a button: the history choice counts either way */
	async function finish(apply: boolean, closed = false): Promise<void> {
		const chosen = diffs.filter((diff) => picked.includes(diff.key));
		if (apply && chosen.length > 0) {
			await setSettings.mutateAsync(prefsPatch(chosen));
		}
		if (fullHistory && !closed) {
			importFull.mutate();
		}
		markOffered.mutate();
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) {
					void finish(false, true);
				}
			}}>
			<DialogContent className='sm:max-w-md'>
				<DialogHeader>
					<DialogTitle>{diffs.length > 0 ? t("settings.services.prefsDialogTitle", { service: label }) : t("settings.services.prefsHistoryTitle", { service: label })}</DialogTitle>
					<DialogDescription>
						{diffs.length > 0 ? t("settings.services.prefsDialogDescription", { service: label }) : t("settings.services.prefsHistoryDescription", { service: label })}
					</DialogDescription>
				</DialogHeader>
				<div className='flex flex-col gap-3 text-sm'>
					{diffs.map((diff) => (
						<label key={diff.key} htmlFor={`${id}-${diff.key}`} className='flex items-center gap-2'>
							<Checkbox
								id={`${id}-${diff.key}`}
								checked={picked.includes(diff.key)}
								onCheckedChange={(checked) => setPicked((current) => (checked ? [...current, diff.key] : current.filter((key) => key !== diff.key)))}
							/>
							<span>
								{diff.key === "titleLanguage" ? t("settings.application.titleLanguage") : t("settings.services.prefsAdult")}: <b>{valueLabel(diff.key, diff.service)}</b>{" "}
								<span className='text-muted-foreground'>{t("settings.services.prefsDialogNow", { value: valueLabel(diff.key, diff.biyori) })}</span>
							</span>
						</label>
					))}
					{asksHistory ? (
						<label htmlFor={`${id}-history`} className='flex items-start gap-2 border-t pt-3'>
							<Checkbox id={`${id}-history`} className='mt-0.5' checked={fullHistory} onCheckedChange={(checked) => setFullHistory(checked === true)} />
							<span className='flex flex-col gap-0.5'>
								<span>{t("settings.services.prefsHistoryFull", { service: label })}</span>
								<span className='text-xs text-muted-foreground'>{t("settings.services.prefsHistoryHintStart")}</span>
								<span className='text-xs text-muted-foreground'>{t("settings.services.prefsHistoryHintSlow", { service: label })}</span>
							</span>
						</label>
					) : null}
				</div>
				<DialogFooter>
					{diffs.length > 0 ? (
						<>
							<Button type='button' variant='outline' disabled={setSettings.isPending} onClick={() => void finish(false)}>
								{t("settings.services.prefsKeep")}
							</Button>
							<Button type='button' disabled={picked.length === 0} loading={setSettings.isPending} onClick={() => void finish(true)}>
								{t("settings.services.prefsApplySelected")}
							</Button>
						</>
					) : (
						<Button type='button' onClick={() => void finish(false)}>
							{t("settings.services.prefsContinue")}
						</Button>
					)}
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

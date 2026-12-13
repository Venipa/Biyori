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
	const diffs = data && settings ? prefDiffs(data.prefs, settings) : [];
	const pending = Boolean(data?.prefs && !data.offered && settings);
	const marked = useRef(false);
	// nothing differs: nothing to ask, so the account counts as asked
	useEffect(() => {
		if (pending && diffs.length === 0 && !marked.current) {
			marked.current = true;
			markOffered.mutate();
		}
	}, [pending, diffs.length, markOffered]);

	if (!data || !pending || diffs.length === 0) {
		return null;
	}
	const label = serviceLabel(data.service);

	async function finish(apply: boolean): Promise<void> {
		const chosen = diffs.filter((diff) => picked.includes(diff.key));
		if (apply && chosen.length > 0) {
			await setSettings.mutateAsync(prefsPatch(chosen));
		}
		markOffered.mutate();
	}

	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open) {
					void finish(false);
				}
			}}>
			<DialogContent className='sm:max-w-md'>
				<DialogHeader>
					<DialogTitle>{t("settings.services.prefsDialogTitle", { service: label })}</DialogTitle>
					<DialogDescription>{t("settings.services.prefsDialogDescription", { service: label })}</DialogDescription>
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
				</div>
				<DialogFooter>
					<Button type='button' variant='outline' disabled={setSettings.isPending} onClick={() => void finish(false)}>
						{t("settings.services.prefsKeep")}
					</Button>
					<Button type='button' disabled={picked.length === 0} loading={setSettings.isPending} onClick={() => void finish(true)}>
						{t("settings.services.prefsApplySelected")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

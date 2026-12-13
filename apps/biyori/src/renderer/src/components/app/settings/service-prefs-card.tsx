import { useTranslation } from "@biyori/translations/react";
import { RotateCcwIcon } from "lucide-react";
import { type PrefDiff, prefDiffs, prefsPatch } from "@/lib/service-prefs";
import { type AccountService, serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/mainview/components/ui/card";
import { cn } from "@/mainview/lib/utils";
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

	function row(key: PrefDiff["key"], name: string, serviceValue: string | boolean | null | undefined, biyoriValue: string | boolean) {
		const diff = diffOf(key);
		return (
			<div className='contents'>
				<span>{name}</span>
				<span className={cn(diff ? "font-medium text-amber-500" : "text-muted-foreground")}>{valueLabel(key, serviceValue)}</span>
				<span>{valueLabel(key, biyoriValue)}</span>
				{diff ? (
					<Button type='button' variant='link' size='sm' className='h-auto justify-self-end p-0' disabled={setSettings.isPending} onClick={() => apply([diff])}>
						{t("settings.services.prefsUseService", { service: label })}
					</Button>
				) : (
					<span className='justify-self-end text-xs text-muted-foreground'>{serviceValue == null ? "" : t("settings.services.prefsSame")}</span>
				)}
			</div>
		);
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
				<div className='grid grid-cols-[1fr_auto_auto_auto] items-center gap-x-6 gap-y-2 text-sm'>
					<span className='text-xs text-muted-foreground'>{t("settings.services.prefsSetting")}</span>
					<span className='text-xs text-muted-foreground'>{label}</span>
					<span className='text-xs text-muted-foreground'>{t("settings.services.prefsBiyori")}</span>
					<span />
					{shares && settings ? row("titleLanguage", t("settings.application.titleLanguage"), prefs?.titleLanguage, settings.titleLanguage) : null}
					{shares && settings ? row("showAdult", t("settings.services.prefsAdult"), prefs?.showAdult, settings.showAdult) : null}
					<span>{t("settings.services.scoreFormat")}</span>
					<span className='text-muted-foreground'>{scoreService}</span>
					<span>{t("settings.services.prefsScoreFollows", { service: label })}</span>
					<span />
				</div>
			</CardContent>
		</Card>
	);
}

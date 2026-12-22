import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useId } from "react";
import type { PlaybackSection } from "@/lib/playback-sections";
import { PlaybackBar } from "@/mainview/components/app/now-playing/playback-bar";
import { SettingsCheckbox } from "@/mainview/components/app/settings/settings-checkbox";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { SettingsCardSwitch } from "@/mainview/components/app/settings/settings-switch";
import { ExperimentalBadge } from "@/mainview/components/app/settings/source-list-detail";
import { Field, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Spinner } from "@/mainview/components/ui/spinner";
import { ToggleRadio, ToggleRadioItem } from "@/mainview/components/ui/toggle-radio";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export function PlaybackPanel() {
	const { t } = useTranslation();
	const modeId = useId();
	const { form } = useSettingsForm();
	const on = useStore(form.store, (state) => state.values.skipSections) === true;
	return (
		<SettingsSectionCard
			title={t("settings.playback.skipTitle")}
			badge={<ExperimentalBadge hint={t("settings.playback.experimentalHint")} />}
			description={t("settings.playback.skipDescription")}
			action={<SettingsCardSwitch name='skipSections' label={t("settings.playback.skipTitle")} />}>
			<div className='@container'>
				<div className='grid gap-4 @xl:grid-cols-[minmax(0,1fr)_18.75rem]'>
					<div className='flex flex-col gap-4'>
						<fieldset disabled={!on} className={cn("flex flex-col gap-4", !on && "pointer-events-none opacity-50")}>
							<form.Field name='skipMode'>
								{(field) => (
									<Field>
										<FieldLabel id={modeId}>{t("settings.playback.mode")}</FieldLabel>
										<ToggleRadio
											aria-labelledby={modeId}
											className='w-fit!'
											disabled={!on}
											value={field.state.value === "auto" ? "auto" : "button"}
											onValueChange={(value) => field.handleChange(value === "auto" ? "auto" : "button")}>
											<ToggleRadioItem value='button'>{t("settings.playback.modeButton")}</ToggleRadioItem>
											<ToggleRadioItem value='auto'>{t("settings.playback.modeAuto")}</ToggleRadioItem>
										</ToggleRadio>
									</Field>
								)}
							</form.Field>
							<div className='flex flex-col gap-2'>
								<SettingsCheckbox name='skipOpenings' label={t("settings.playback.openings")} />
								<SettingsCheckbox name='skipEndings' label={t("settings.playback.endings")} />
							</div>
						</fieldset>
						{on ? <SkipStatusLine /> : null}
						<FieldDescription className='text-xs'>{t("settings.playback.limits")}</FieldDescription>
					</div>
					<SkipPreview />
				</div>
			</div>
		</SettingsSectionCard>
	);
}

/** What happened with the playing episode, or why nothing does; polled only while the page is open. */
function SkipStatusLine() {
	const { t } = useTranslation();
	const { defaultValues } = useSettingsForm();
	const status = trpc.media.skipStatus.useQuery(undefined, { refetchInterval: 2000 }).data;
	if (status === undefined) {
		return null;
	}
	const text = !defaultValues.skipSections
		? t("settings.playback.statusSave")
		: !status
			? t("settings.playback.statusWaiting")
			: status.phase === "reading"
				? t("settings.playback.statusReading", { title: status.title })
				: status.phase === "unsupported"
					? t("settings.playback.statusUnsupported", { title: status.title })
					: t(
							status.found.length === 2
								? "settings.playback.statusBoth"
								: status.found[0] === "opening"
									? "settings.playback.statusOpening"
									: status.found[0] === "ending"
										? "settings.playback.statusEnding"
										: "settings.playback.statusNone",
							{ title: status.title },
						);
	const reading = defaultValues.skipSections && status?.phase === "reading";
	return (
		<p className='flex items-start gap-2 text-xs text-muted-foreground' role='status'>
			{reading ? (
				<Spinner size='sm' />
			) : (
				<span aria-hidden className={cn("mt-1 size-2 shrink-0 rounded-full", defaultValues.skipSections && status?.found.length ? "bg-success" : "bg-muted-foreground")} />
			)}
			<span>
				{text}
				{defaultValues.skipSections && status && status.read > 0 ? ` ${t("settings.playback.statusRead", { read: status.read, total: status.total })}` : null}
			</span>
		</p>
	);
}

/** Shown while nothing plays: Frieren, as in the Discord preview. */
const EXAMPLE_BANNER = "https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg";
const EXAMPLE_SECTIONS: PlaybackSection[] = [
	{ kind: "opening", start: 68, end: 158 },
	{ kind: "ending", start: 1344, end: 1434 },
];

/** The prompt as mpv draws it, over the playing title's art; larger than in the player so it can be read. */
function SkipPreview() {
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const values = useStore(form.store, (state) => state.values);
	const match = trpc.media.nowPlaying.useQuery().data?.match;
	const auto = values.skipMode === "auto";
	const kind = values.skipOpenings === false && values.skipEndings !== false ? "ending" : "opening";
	const sections = EXAMPLE_SECTIONS.filter((section) => (section.kind === "opening" ? values.skipOpenings : values.skipEndings));
	const section = sections.find((item) => item.kind === kind);
	const image = match?.bannerUrl || match?.coverUrl || EXAMPLE_BANNER;
	return (
		<div className={cn("flex max-w-75 flex-col gap-2", !values.skipSections && "opacity-50")}>
			<p className='text-xs text-muted-foreground'>{t("settings.playback.previewCaption")}</p>
			<div className='relative aspect-video overflow-hidden rounded-lg bg-black'>
				<img
					key={image}
					src={image}
					alt=''
					className='size-full object-cover opacity-70'
					referrerPolicy='no-referrer'
					// offline or a moved link: a black picture instead of a broken-image icon
					onError={(event) => {
						event.currentTarget.style.visibility = "hidden";
					}}
				/>
				{section ? (
					<span className='absolute right-3 bottom-8 flex items-center gap-3 bg-[oklch(0.19_0_0/0.9)] px-2.5 py-1.5 text-xs text-white'>
						<span className='font-semibold'>
							{auto
								? t(kind === "opening" ? "settings.playback.previewSkippedOpening" : "settings.playback.previewSkippedEnding")
								: t(kind === "opening" ? "nowPlaying.skipOpening" : "nowPlaying.skipEnding")}
						</span>
						<span className='text-[0.65rem] text-white/70'>{auto ? t("settings.playback.previewGoBack") : "Tab"}</span>
					</span>
				) : null}
				<span className='absolute inset-x-3 bottom-3'>
					<PlaybackBar className='h-1' position={section ? (auto ? section.end : section.start + 5) : 0} duration={1474} mark={null} sections={sections} />
				</span>
			</div>
		</div>
	);
}

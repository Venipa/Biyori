import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { TvIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { presenceParts } from "@/lib/discord-presence";
import { clock } from "@/mainview/components/app/now-playing/playback-bar";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { ServiceLogo, serviceLabel, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

/** Shown when nothing plays or the playing entry is private, so the card never goes blank. */
const EXAMPLE = {
	title: "Sousou no Frieren",
	coverUrl: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg",
	episode: 7,
};

/** Discord pads the first part: "01:39", "01:59:00" */
function discordClock(ms: number): string {
	const text = clock(ms / 1000);
	return text.indexOf(":") === 1 ? `0${text}` : text;
}

/** The profile card and member-list line Discord shows for Biyori's activity, built with the same parts the client sends. */
export function DiscordPreview() {
	const { t } = useTranslation();
	const { form } = useSettingsForm();
	const values = useStore(form.store, (state) => state.values);
	const service = useActiveService();
	const snapshot = trpc.media.nowPlaying.useQuery().data;
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);
	const playing = snapshot?.match && snapshot.parsed && !snapshot.match.private ? snapshot : null;
	const source = playing?.match
		? { title: playing.match.title, coverUrl: playing.match.coverUrl, episode: playing.parsed?.episode ?? null, startedAt: playing.startedAt, playback: playing.playback }
		: { ...EXAMPLE, startedAt: now - 754_000, playback: null };
	const parts = presenceParts(
		{ ...source, userName: snapshot?.user.name || null, isPrivate: false },
		{
			showElapsedTime: values.showElapsedTime === true,
			discordShowButton: values.discordShowButton !== false,
			discordShowAccount: values.discordShowAccount !== false,
			discordStatusName: values.discordStatusName === "app" ? "app" : "title",
		},
		{
			episode: (episode) => t("nowPlaying.episodeNumber", { episode }),
			watching: t("list.watching"),
		},
		now,
	);
	const caption = !values.updateRichPresence
		? t("settings.sharing.previewOff")
		: playing
			? t("settings.sharing.previewNow")
			: snapshot?.match?.private
				? t("settings.sharing.previewPrivate")
				: t("settings.sharing.previewExample");
	const appName = String(values.discordApplicationId ?? "").trim() ? t("settings.sharing.previewYourApp") : "Biyori";
	const name = parts?.name ?? appName;
	return (
		<div className={cn("flex flex-col gap-2", !values.updateRichPresence && "opacity-50")}>
			<p className='text-xs text-muted-foreground'>{caption}</p>
			{/* Discord's own dark theme, not the app's: this is how other people see it */}
			<div className='flex w-full max-w-75 flex-col gap-3 rounded-lg bg-[oklch(0.255_0.006_270)] p-3 text-[oklch(0.96_0.003_270)]'>
				<p className='truncate text-xs font-medium'>{t("settings.sharing.previewWatching", { name })}</p>
				<div className='flex items-center gap-3'>
					<div className='relative size-15 shrink-0'>
						<img
							key={source.coverUrl}
							src={source.coverUrl}
							alt=''
							className='size-15 rounded-lg bg-[oklch(0.32_0.006_270)] object-cover'
							referrerPolicy='no-referrer'
							// offline or a moved link: keep the plain tile instead of a broken-image icon
							onError={(event) => {
								event.currentTarget.style.visibility = "hidden";
							}}
						/>
						<span
							className='absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border-[3px] border-[oklch(0.255_0.006_270)] bg-[oklch(0.2_0.005_270)]'
							title={parts?.smallText}>
							<ServiceLogo service={service} className='size-3.5' />
						</span>
					</div>
					<div className='flex min-w-0 flex-1 flex-col gap-0.5 text-sm leading-tight'>
						<span className='truncate font-semibold'>{parts?.details}</span>
						<span className='truncate'>{parts?.state}</span>
						{parts?.start && parts.end ? (
							<span className='flex items-center gap-2 font-mono text-xs'>
								{discordClock(now - parts.start)}
								<span className='h-0.5 flex-1 rounded-full bg-[oklch(0.45_0.008_270)]'>
									<span
										className='block h-full rounded-full bg-[oklch(0.96_0.003_270)]'
										style={{ width: `${Math.min(100, ((now - parts.start) / (parts.end - parts.start)) * 100)}%` }}
									/>
								</span>
								{discordClock(parts.end - parts.start)}
							</span>
						) : parts?.start ? (
							<span className='flex items-center gap-1 font-mono text-xs font-semibold text-[oklch(0.72_0.17_150)]'>
								<TvIcon aria-hidden className='size-3.5' />
								{discordClock(now - parts.start)}
							</span>
						) : null}
					</div>
				</div>
				{parts?.button ? <span className='rounded-sm bg-[oklch(0.42_0.008_270)] py-1.5 text-center text-sm font-medium'>{serviceLabel(service)}</span> : null}
			</div>
			<div className='flex w-full max-w-75 items-center gap-2 rounded-md bg-[oklch(0.23_0.006_270)] px-2 py-1.5 text-[oklch(0.96_0.003_270)]'>
				<span aria-hidden className='size-8 shrink-0 rounded-full bg-[oklch(0.45_0.05_280)]' />
				<span className='flex min-w-0 flex-col text-sm leading-tight'>
					<span className='truncate'>{snapshot?.user.name || t("settings.sharing.previewYou")}</span>
					<span className='flex items-center gap-1 text-xs text-[oklch(0.75_0.008_270)]'>
						<TvIcon aria-hidden className='size-3 shrink-0 text-[oklch(0.72_0.17_150)]' />
						<span className='truncate'>{name}</span>
					</span>
				</span>
			</div>
			{parts?.smallText ? <p className='text-xs text-muted-foreground'>{t("settings.sharing.previewSmallText", { name: parts.smallText })}</p> : null}
		</div>
	);
}

/** "Connected to Discord" or why the presence isn't showing; polled only while the card is open. */
export function DiscordStatus() {
	const { t } = useTranslation();
	const status = trpc.media.discordStatus.useQuery(undefined, { refetchInterval: 2000 }).data;
	if (!status) {
		return null;
	}
	return (
		<p className='flex items-center gap-2 text-xs text-muted-foreground'>
			<span aria-hidden className={cn("size-2 rounded-full", status === "connected" ? "bg-success" : "bg-muted-foreground")} />
			{status === "connected" ? t("settings.sharing.statusConnected") : status === "off" ? t("settings.sharing.statusSave") : t("settings.sharing.statusWaiting")}
		</p>
	);
}

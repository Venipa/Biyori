import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useAnimeInfoForm } from "@/mainview/components/app/anime-info/info-form";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { Input } from "@/mainview/components/ui/input";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { type EpisodeState, episodeGrid, episodeState } from "@/mainview/lib/episode-grid";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const RANGE = 200;
const cellTone: Record<EpisodeState, string> = {
	watched: "bg-primary text-primary-foreground hover:bg-primary/85",
	library: "bg-emerald-600/80 text-white hover:bg-emerald-600",
	aired: "bg-muted text-foreground hover:bg-accent",
	upcoming: "border border-dashed border-border text-muted-foreground hover:bg-muted/50",
};

export function AnimeEpisodesTab({
	anime,
	readOnly,
}: {
	anime: { id: number; title: string; episodes: number; airingStatus: string | null; lastAiredEpisode: number | null };
	readOnly: boolean;
}) {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const nav = useAnimeInfoNav();
	const utils = trpc.useUtils();
	const { form } = useAnimeInfoForm();
	const progressValue = useStore(form.store, (state) => state.values.progress);
	const progress = readOnly || typeof progressValue !== "number" ? 0 : progressValue;
	const files = trpc.library.episodes.useQuery({ animeId: anime.id });
	const playEpisode = trpc.library.playEpisode.useMutation();
	const searchTorrents = trpc.torrents.search.useMutation({
		onSuccess: (next) => {
			utils.torrents.list.setData(undefined, next);
		},
	});
	const local = useMemo(() => new Set((files.data ?? []).map((file) => file.episode)), [files.data]);
	const { aired, total } = episodeGrid({ ...anime, progress, localMax: Math.max(0, ...local) });
	const next = Math.min(progress + 1, total);
	const [range, setRange] = useState(() => Math.floor((next - 1) / RANGE));
	const [jump, setJump] = useState("");
	const [focusEpisode, setFocusEpisode] = useState<number | null>(null);
	const ranges = Math.ceil(total / RANGE);
	const start = range * RANGE + 1;
	const end = Math.min(total, start + RANGE - 1);

	useEffect(() => {
		if (focusEpisode == null) {
			return;
		}
		const cell = document.querySelector<HTMLElement>(`[data-episode-cell="${focusEpisode}"]`);
		cell?.focus();
		cell?.scrollIntoView({ block: "nearest" });
		setFocusEpisode(null);
	}, [focusEpisode]);

	const goTo = () => {
		const episode = Number(jump);
		if (!Number.isInteger(episode) || episode < 1 || episode > total) {
			return;
		}
		setRange(Math.floor((episode - 1) / RANGE));
		setFocusEpisode(episode);
		setJump("");
	};

	const stateLabel: Record<EpisodeState, string> = {
		watched: t("anime.episodeWatched"),
		library: t("anime.episodeInLibrary"),
		aired: t("anime.episodeAired"),
		upcoming: t("anime.episodeUpcoming"),
	};

	const cells: React.ReactNode[] = [];
	for (let episode = start; episode <= end; episode += 1) {
		const state = episodeState(episode, progress, local, aired);
		const label = `${t("anime.episodeNumber", { episode })} · ${stateLabel[state]}${local.has(episode) && state === "watched" ? ` · ${stateLabel.library}` : ""}`;
		const className = cn(
			"h-7 rounded-md text-xs tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
			cellTone[state],
			episode === next && progress < total && "ring-2 ring-emerald-400 ring-offset-1 ring-offset-popover",
		);
		if (local.has(episode)) {
			cells.push(
				<button
					key={episode}
					type='button'
					data-episode-cell={episode}
					title={label}
					aria-label={label}
					className={className}
					onClick={() => {
						void playEpisode.mutateAsync({ animeId: anime.id, episode });
					}}>
					{episode}
				</button>,
			);
			continue;
		}
		cells.push(
			<DropdownMenu key={episode}>
				<DropdownMenuTrigger data-episode-cell={episode} title={label} aria-label={label} className={className}>
					{episode}
				</DropdownMenuTrigger>
				<DropdownMenuContent className='w-auto'>
					<DropdownMenuGroup>
						<DropdownMenuLabel>{label}</DropdownMenuLabel>
						{readOnly ? null : (
							<DropdownMenuItem
								onClick={() => {
									form.setFieldValue("progress", episode);
								}}>
								{t("anime.setProgressTo", { episode })}
							</DropdownMenuItem>
						)}
						<DropdownMenuItem
							onClick={() => {
								void searchTorrents.mutateAsync({ title: anime.title }).then(() => {
									nav.close();
									void navigate({ to: "/app/torrents" });
								});
							}}>
							{t("anime.searchTorrents")}
						</DropdownMenuItem>
					</DropdownMenuGroup>
				</DropdownMenuContent>
			</DropdownMenu>,
		);
	}

	return (
		<div className='flex flex-col gap-3 pr-3 pb-3'>
			<div className='flex flex-wrap items-center gap-1'>
				{ranges > 1
					? Array.from({ length: ranges }, (_, index) => {
							const from = index * RANGE + 1;
							const to = Math.min(total, from + RANGE - 1);
							return (
								<button
									// biome-ignore lint/suspicious/noArrayIndexKey: ranges are positional
									key={index}
									type='button'
									aria-pressed={index === range}
									className={cn(
										"rounded-full border px-2 py-0.5 text-xs tabular-nums transition-colors",
										index === range ? "border-transparent bg-secondary text-secondary-foreground" : "text-muted-foreground hover:bg-muted",
									)}
									onClick={() => setRange(index)}>
									{from}–{to}
								</button>
							);
						})
					: null}
				<label className='ml-auto flex items-center gap-1.5 text-xs text-muted-foreground'>
					{t("anime.goToEpisode")}
					<Input
						className='h-7 w-20 tabular-nums'
						inputMode='numeric'
						value={jump}
						onChange={(event) => setJump(event.target.value.replace(/\D/g, ""))}
						onKeyDown={(event) => {
							if (event.key === "Enter") {
								event.preventDefault();
								goTo();
							}
						}}
					/>
				</label>
			</div>
			<div className='grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1 p-0.5'>{cells}</div>
			<div className='flex flex-wrap gap-3 text-xs text-muted-foreground'>
				{(Object.keys(cellTone) as EpisodeState[]).map((state) => (
					<span key={state} className='flex items-center gap-1.5'>
						<span className={cn("size-2.5 rounded-sm", cellTone[state])} />
						{stateLabel[state]}
					</span>
				))}
			</div>
		</div>
	);
}

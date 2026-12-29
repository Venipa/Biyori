import { useTranslation } from "@biyori/translations/react";
import { useState } from "react";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { AnimeListAction } from "@/mainview/components/app/anime/list-action";
import { AnimeSeriesInfo } from "@/mainview/components/app/anime-info/series-info";
import { UnrecognizedPlayback } from "@/mainview/components/app/now-playing/unrecognized";
import { formatNowPlayingLine, type NowPlayingSnapshot } from "@/mainview/components/app/now-playing/utils";
import { Button } from "@/mainview/components/ui/button";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { trpc } from "@/mainview/trpc";

/** The file's title is known (matched by hand, by its folder or a rule) but not on the list, so nothing is tracked until the user adds it. */
export function OffListPlayback({ snapshot, offList }: { snapshot: NowPlayingSnapshot; offList: NonNullable<NowPlayingSnapshot["offList"]> }) {
	const { t } = useTranslation();
	const animeInfo = useAnimeInfoNav();
	const detail = trpc.anime.byId.useQuery({ id: offList.id }, { placeholderData: undefined }).data;
	const [choosing, setChoosing] = useState(false);
	if (choosing) {
		return <UnrecognizedPlayback snapshot={snapshot} />;
	}
	const line = formatNowPlayingLine(snapshot.parsed?.episode, snapshot.parsed?.group, offList.type === "Movie");
	return (
		<div className='grid grid-cols-[14rem_1fr] items-start gap-x-4'>
			<div className='aspect-2/3 w-full overflow-hidden rounded-md border bg-muted shadow-md ring-1 ring-foreground/10'>
				<AnimeCover id={offList.id} coverUrl={offList.coverUrl || undefined} alt={t("nowPlaying.keyArt", { title: offList.title })} className='size-full object-cover' />
			</div>
			<div className='flex min-w-0 flex-col gap-4 py-2'>
				<header className='flex flex-col gap-1'>
					<h1 className='text-balance text-lg font-semibold text-foreground sm:text-xl'>{offList.title}</h1>
					<p className='text-sm text-muted-foreground'>{[line, snapshot.media?.player].filter(Boolean).join(" · ")}</p>
				</header>
				<div className='flex max-w-xl flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm'>
					<span className='min-w-0 flex-1'>{t("nowPlaying.offList")}</span>
					{/* the tracker matches the file again once the title is added */}
					<AnimeListAction mediaId={offList.id} size='sm' className='w-auto' />
				</div>
				<div className='flex flex-wrap gap-2'>
					<Button type='button' variant='secondary' size='sm' onClick={() => animeInfo.open({ id: offList.id, infoTab: "main" })}>
						{t("nowPlaying.showDetails")}
					</Button>
					<Button type='button' variant='ghost' size='sm' onClick={() => setChoosing(true)}>
						{t("nowPlaying.chooseAnother")}
					</Button>
				</div>
				{detail ? <AnimeSeriesInfo anime={{ ...detail, yourScore: null }} /> : null}
			</div>
		</div>
	);
}

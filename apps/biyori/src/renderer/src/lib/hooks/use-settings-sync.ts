import { useEffect, useRef } from "react";
import { trpc } from "@/mainview/trpc";

/** One settings subscription per window; keeps `settings.get` live and refreshes data that depends on changed keys. */
export function useSettingsSync(): void {
	const utils = trpc.useUtils();
	// main filters adult titles and picks title languages when it loads these; settings also change without the event below (setData)
	const shown = trpc.settings.get.useQuery(undefined, { select: (settings) => `${settings.showAdult} ${settings.titleLanguage}` }).data;
	const loadedWith = useRef(shown);
	useEffect(() => {
		if (loadedWith.current !== undefined && shown !== loadedWith.current) {
			void Promise.all([
				utils.community.saved.reset(),
				utils.community.overview.reset(),
				utils.entity.studio.reset(),
				utils.entity.credits.reset(),
				utils.entity.character.reset(),
			]);
		}
		loadedWith.current = shown;
	}, [shown, utils]);
	trpc.settings.onChange.useSubscription(undefined, {
		onData: (settings) => {
			const prev = utils.settings.get.getData();
			utils.settings.get.setData(undefined, settings);
			if (!prev) {
				return;
			}
			if (JSON.stringify(prev.libraryFolders) !== JSON.stringify(settings.libraryFolders)) {
				void utils.library.summary.invalidate();
			}
			if (prev.titleLanguage !== settings.titleLanguage) {
				void Promise.all([utils.anime.list.invalidate(), utils.anime.listed.invalidate(), utils.anime.byId.invalidate(), utils.anilist.search.invalidate()]);
			}
		},
	});
}

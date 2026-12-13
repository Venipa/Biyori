import { useTranslation } from "@biyori/translations/react";
import { useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { parseAnimeInfoId } from "@/lib/schemas/anime-info-search";
import { AnimeTitlePage } from "@/mainview/components/app/anime-info/title-page";
import { selectAnimeInfoDialog, shouldHydrateAnimeInfoUrl } from "@/mainview/lib/anime-info-dialog-state";
import { clearAnimeInfoFromHistory, useAnimeInfoNav, useAnimeInfoOpen } from "@/mainview/lib/anime-info-nav";
import { savedAnimeInfo } from "@/mainview/lib/anime-info-stack";
import { trpc } from "@/mainview/trpc";

/** Title page for the open anime, over the main content area; opened from the store or the URL's ?id=. */
export function AppAnimeTitlePage() {
	const nav = useAnimeInfoNav();
	const fromStore = useAnimeInfoOpen();
	const utils = trpc.useUtils();
	const fromUrlId = useRouterState({
		select: (state) => parseAnimeInfoId(state.location.search.id),
	});
	const fromUrlTab = useRouterState({
		select: (state) => {
			const tab = state.location.search.infoTab;
			return tab === "main" || tab === "list" || tab === "episodes" ? tab : undefined;
		},
	});
	const savedFrames = useRouterState({ select: (state) => savedAnimeInfo(state.location.state, parseAnimeInfoId(state.location.search.id)) });
	const fromUrlBook = useRouterState({ select: (state) => (state.location.search as { type?: unknown }).type === "manga" });
	const ignoreUrlRef = useRef(false);
	const lastUrlIdRef = useRef(fromUrlId);
	const id = fromStore?.id;
	const infoTab = fromStore?.infoTab ?? fromUrlTab ?? "main";
	const book = fromStore?.mediaType === "MANGA";
	const byIdQuery = trpc.anime.byId.useQuery({ id: id ?? 0 }, { enabled: id != null && !book, staleTime: 30_000 });
	const bookQuery = trpc.anime.bookById.useQuery({ id: id ?? 0 }, { enabled: id != null && book, staleTime: 30_000 });
	const ensureAnime = trpc.anime.ensure.useMutation({
		onSuccess: (detail) => {
			utils.anime.byId.setData({ id: detail.id }, detail);
		},
	});
	const ensureRef = useRef(ensureAnime);
	ensureRef.current = ensureAnime;
	const stayOpenRef = useRef(false);
	const lastShownRef = useRef<NonNullable<typeof byIdQuery.data> | undefined>(undefined);
	const ensureForThisId = ensureAnime.variables?.id === id;
	const { t } = useTranslation();
	const ensureError = id != null && ensureAnime.isError && ensureForThisId ? (ensureAnime.error.message ?? t("anime.couldNotLoad")) : undefined;
	const gate = selectAnimeInfoDialog({
		id,
		data: byIdQuery.data ?? undefined,
		isFetched: byIdQuery.isFetched,
		isPlaceholderData: byIdQuery.isPlaceholderData,
		ensurePendingForId: ensureAnime.isPending && ensureAnime.variables?.id === id,
		ensureError,
		armed: stayOpenRef.current,
		lastShown: lastShownRef.current,
	});
	stayOpenRef.current = gate.nextArmed;
	if (gate.painted) {
		lastShownRef.current = gate.painted;
	}

	const closePage = () => {
		ignoreUrlRef.current = true;
		nav.close();
	};

	useEffect(() => {
		const lastUrlId = lastUrlIdRef.current;
		lastUrlIdRef.current = fromUrlId;
		if (fromUrlId == null) {
			ignoreUrlRef.current = false;
			// browser back or a link to another page dropped ?id=: leave the title page too
			if (lastUrlId != null) {
				clearAnimeInfoFromHistory();
			}
			return;
		}
		// back/forward onto an entry the page wrote: its title and trail come back as they were
		if (savedFrames && !ignoreUrlRef.current) {
			nav.restore(savedFrames);
			return;
		}
		// the URL moved to another title on its own (history back/forward, a link): follow it
		if (lastUrlId != null && fromUrlId !== lastUrlId && id != null && id !== fromUrlId) {
			nav.open({ id: fromUrlId, infoTab: fromUrlTab ?? "main", mediaType: fromUrlBook ? "MANGA" : undefined });
			return;
		}
		if (
			!shouldHydrateAnimeInfoUrl({
				urlId: fromUrlId,
				storeId: id,
				ignoreUrlUntilCleared: ignoreUrlRef.current,
			})
		) {
			return;
		}
		nav.open({ id: fromUrlId, infoTab: fromUrlTab ?? "main", mediaType: fromUrlBook ? "MANGA" : undefined });
	}, [id, fromUrlId, fromUrlTab, fromUrlBook, savedFrames, nav]);

	useEffect(() => {
		if (id == null) {
			if (!ensureRef.current.isPending) {
				ensureRef.current.reset();
			}
			return;
		}
		if (!gate.shouldEnsure || book) {
			return;
		}
		void ensureRef.current.mutateAsync({ id }).catch(() => undefined);
	}, [id, gate.shouldEnsure, book]);

	useEffect(() => {
		if (!gate.pending) {
			return;
		}
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") {
				return;
			}
			event.preventDefault();
			ignoreUrlRef.current = true;
			nav.close();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [gate.pending, nav]);

	if (book && id != null) {
		const data = bookQuery.data?.id === id ? bookQuery.data : null;
		return (
			<AnimeTitlePage
				anime={data}
				book={data ? { chapters: data.chapters, volumes: data.volumes } : undefined}
				ensureError={bookQuery.error?.message}
				infoTab='main'
				onBackTo={nav.backTo}
				onClose={closePage}
				history={fromStore?.history}
			/>
		);
	}
	if (!gate.dialogOpen) {
		return null;
	}
	return (
		<AnimeTitlePage
			anime={gate.painted ?? null}
			ensureError={ensureError}
			infoTab={infoTab}
			onNavigate={nav.navigateTo}
			onBackTo={nav.backTo}
			onClose={closePage}
			history={fromStore?.history}
		/>
	);
}

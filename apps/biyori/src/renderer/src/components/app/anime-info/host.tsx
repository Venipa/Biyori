import { useTranslation } from "@biyori/translations/react";
import { useRouterState } from "@tanstack/react-router";
import { BookOpenIcon, ExternalLinkIcon, RotateCwIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { parseAnimeInfoId } from "@/lib/schemas/anime-info-search";
import { AnimeTitlePage } from "@/mainview/components/app/anime-info/title-page";
import { serviceLabel, serviceMangaUrl, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Spinner } from "@/mainview/components/ui/spinner";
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
	const service = useActiveService();
	const bookQuery = trpc.anime.bookById.useQuery({ id: id ?? 0 }, { enabled: id != null && book, staleTime: 30_000, retry: false });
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
				ensureError={
					bookQuery.error ? (
						<BookHint
							title={t("anime.bookLoadFailed")}
							description={bookQuery.error.message}
							url={serviceMangaUrl(service, id)}
							urlLabel={t("anime.openOnService", { service: serviceLabel(service) })}
							onRetry={() => void bookQuery.refetch()}
							retrying={bookQuery.isFetching}
						/>
					) : undefined
				}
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

function BookHint({
	title,
	description,
	url,
	urlLabel,
	onRetry,
	retrying,
}: {
	title: string;
	description: string;
	url: string;
	urlLabel: string;
	onRetry?: () => void;
	retrying?: boolean;
}) {
	const { t } = useTranslation();
	return (
		<div role='status' className='flex max-w-md items-start gap-3 rounded-lg border bg-card p-4'>
			<BookOpenIcon className='mt-0.5 size-5 shrink-0 text-muted-foreground' aria-hidden />
			<div className='flex min-w-0 flex-col gap-1'>
				<p className='text-sm font-medium'>{title}</p>
				<p className='text-sm text-muted-foreground'>{description}</p>
				<div className='mt-2 flex flex-wrap gap-2'>
					{onRetry ? (
						<Button type='button' size='sm' disabled={retrying} onClick={onRetry}>
							{retrying ? <Spinner size='sm' /> : <RotateCwIcon data-icon='inline-start' />}
							{t("common.retry")}
						</Button>
					) : null}
					<Button type='button' size='sm' variant={onRetry ? "outline" : "default"} onClick={() => void desktopRpc.request.openExternal({ url })}>
						{urlLabel}
						<ExternalLinkIcon data-icon='inline-end' />
					</Button>
				</div>
			</div>
		</div>
	);
}

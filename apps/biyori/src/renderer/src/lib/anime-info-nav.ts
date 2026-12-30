import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { type AnimeInfoFrame, jumpAnimeInfoFrame, pushAnimeInfoFrame, replaceAnimeInfoFrame, type SavedAnimeInfo } from "@/mainview/lib/anime-info-stack";
import { lastAppHrefWithTitle } from "@/mainview/lib/last-app-page";
import { rememberOpenedAnime } from "@/mainview/lib/recent-anime";
import { trpc } from "@/mainview/trpc";

type AnimeInfoOpen = AnimeInfoFrame & {
	history: AnimeInfoFrame[];
};

const PREFETCH = { staleTime: 30_000 } as const;

let current: AnimeInfoFrame | undefined;
/** history index of the entry before open() pushed the page; close() goes back to it, past every related step */
let baseIndex: number | undefined;
let stack: AnimeInfoFrame[] = [];
let snapshot: AnimeInfoOpen | undefined;
const listeners = new Set<() => void>();
type LeaveGuard = (leave: () => void) => void;
/** the last one added asks first: it sits on top (a reply panel over the title's form) */
let leaveGuards: LeaveGuard[] = [];

/** For a title page that holds unsaved edits or an unsent reply: anything that leaves or swaps the title asks first. A guard calls `leave` once nothing of it is left to lose. */
export function addAnimeInfoLeaveGuard(guard: LeaveGuard): () => void {
	leaveGuards = [...leaveGuards, guard];
	return () => {
		leaveGuards = leaveGuards.filter((item) => item !== guard);
	};
}

/** Runs `leave` now, or after every open prompt was answered with leaving. */
export function guardAnimeInfoLeave(leave: () => void): void {
	const guard = leaveGuards.at(-1);
	if (guard) {
		guard(() => {
			leaveGuards = leaveGuards.filter((item) => item !== guard);
			guardAnimeInfoLeave(leave);
		});
		return;
	}
	leave();
}

function emit(): void {
	for (const listener of listeners) {
		listener();
	}
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function getAnimeInfoOpen(): AnimeInfoOpen | undefined {
	return snapshot;
}

function applyFrame(next: { stack: AnimeInfoFrame[]; current: AnimeInfoFrame | undefined }): void {
	const same = current?.id === next.current?.id && current?.infoTab === next.current?.infoTab && stack.length === next.stack.length;
	stack = next.stack;
	current = next.current;
	if (same) {
		return;
	}
	snapshot = current ? { ...current, history: stack } : undefined;
	emit();
}

function clearAnimeInfoStore(): void {
	stack = [];
	current = undefined;
	snapshot = undefined;
	emit();
}

/** The URL lost its ?id= (browser back, a sidebar link): drop the page without touching history. */
export function clearAnimeInfoFromHistory(): void {
	baseIndex = undefined;
	if (current) {
		clearAnimeInfoStore();
	}
}

/** Mirrors the open id into the URL; a fresh open pushes one entry, moves inside the page replace it. */
/** Mirrors the open title into the URL and saves the trail in the entry, so back/forward restore both. */
function syncSearchId(navigate: ReturnType<typeof useNavigate>, frame: Pick<AnimeInfoFrame, "id" | "mediaType">, replace: boolean): void {
	const { id } = frame;
	const type = frame.mediaType === "MANGA" ? ("manga" as const) : undefined;
	const animeInfo: SavedAnimeInfo | undefined = current ? { stack, current, base: baseIndex ?? null } : undefined;
	void navigate({
		to: ".",
		replace,
		search: (prev) => ((prev.id === id || prev.id === String(id)) && prev.type === type ? prev : { ...prev, id, infoTab: undefined, type }),
		state: (prev) => ({ ...prev, animeInfo }),
	});
}

/** Warms the page's query: books have their own. */
function prefetchFrame(utils: ReturnType<typeof trpc.useUtils>, frame: Pick<AnimeInfoFrame, "id" | "mediaType">): void {
	if (frame.mediaType === "MANGA") {
		void utils.anime.bookById.prefetch({ id: frame.id }, PREFETCH);
		return;
	}
	void utils.anime.byId.prefetch({ id: frame.id }, PREFETCH);
}

/** Adds the title to the recently opened ones, which are anime only. */
function rememberFrame(utils: ReturnType<typeof trpc.useUtils>, frame: Pick<AnimeInfoFrame, "id" | "mediaType">): void {
	if (frame.mediaType !== "MANGA") {
		void utils.account.status.ensureData().then(({ service }) => rememberOpenedAnime(service, frame.id));
	}
}

function clearSearch(navigate: ReturnType<typeof useNavigate>): void {
	void navigate({
		to: ".",
		replace: true,
		search: (prev) => {
			if (prev.id == null && prev.infoTab == null && prev.type == null) {
				return prev;
			}
			return {
				...prev,
				id: undefined,
				infoTab: undefined,
				type: undefined,
			};
		},
	});
}

export function useAnimeInfoOpen(): AnimeInfoOpen | undefined {
	return useSyncExternalStore(subscribe, getAnimeInfoOpen, getAnimeInfoOpen);
}

export function useAnimeInfoNav() {
	const navigate = useNavigate();
	const router = useRouter();
	const utils = trpc.useUtils();

	const open = useCallback(
		(options: AnimeInfoFrame) => {
			if (current != null && current.id !== options.id && leaveGuards.length > 0) {
				guardAnimeInfoLeave(() => open(options));
				return;
			}
			prefetchFrame(utils, options);
			rememberFrame(utils, options);
			if (router.state.location.pathname.startsWith("/app/settings")) {
				// a title is never shown over settings: go back to the last app page, which opens it from ?id= (the unsaved-settings prompt can cancel this)
				void navigate({ href: lastAppHrefWithTitle(options.id, options.mediaType === "MANGA") });
				return;
			}
			const fresh = current == null;
			applyFrame(replaceAnimeInfoFrame(options));
			const urlId = (router.state.location.search as { id?: unknown }).id;
			const urlType = (router.state.location.search as { type?: unknown }).type;
			if ((urlId === options.id || urlId === String(options.id)) && (urlType === "manga") === (options.mediaType === "MANGA")) {
				return;
			}
			if (fresh) {
				baseIndex = router.state.location.state.__TSR_index;
			}
			syncSearchId(navigate, options, !fresh);
		},
		[navigate, router, utils],
	);

	const push = useCallback(
		(options: AnimeInfoFrame, from?: Pick<AnimeInfoFrame, "title" | "coverUrl" | "season">) => {
			if (leaveGuards.length > 0) {
				guardAnimeInfoLeave(() => push(options, from));
				return;
			}
			prefetchFrame(utils, options);
			rememberFrame(utils, options);
			const next = pushAnimeInfoFrame(stack, current, options, from);
			// a real step gets its own history entry, so browser back returns to the title before it
			const stepped = next.stack.length > stack.length;
			applyFrame(next);
			syncSearchId(navigate, options, !stepped);
		},
		[navigate, utils],
	);

	const closeStore = useCallback(() => {
		if (leaveGuards.length > 0) {
			guardAnimeInfoLeave(closeStore);
			return;
		}
		const steps = baseIndex == null ? 0 : baseIndex - router.state.location.state.__TSR_index;
		baseIndex = undefined;
		clearAnimeInfoStore();
		if (steps < 0) {
			router.history.go(steps);
			return;
		}
		clearSearch(navigate);
	}, [navigate, router]);

	const backTo = useCallback(
		(index: number) => {
			if (leaveGuards.length > 0) {
				guardAnimeInfoLeave(() => backTo(index));
				return;
			}
			const steps = stack.length - index;
			const next = jumpAnimeInfoFrame(stack, index);
			if (next.current) {
				prefetchFrame(utils, next.current);
				applyFrame(next);
				// every frame in the trail has its own entry: walk back to it, so forward still works
				router.history.go(-steps);
				return;
			}
			closeStore();
		},
		[closeStore, router, utils],
	);

	const close = closeStore;

	const navigateTo = useCallback(
		(id: number) => {
			if (leaveGuards.length > 0) {
				guardAnimeInfoLeave(() => navigateTo(id));
				return;
			}
			void utils.anime.byId.prefetch({ id }, PREFETCH);
			applyFrame(replaceAnimeInfoFrame({ id, infoTab: current?.infoTab }));
			syncSearchId(navigate, { id }, true);
		},
		[navigate, utils],
	);

	/** Back/forward landed on an entry the page wrote: bring back that title and its trail. */
	const restore = useCallback(
		(saved: SavedAnimeInfo) => {
			baseIndex = saved.base ?? undefined;
			prefetchFrame(utils, saved.current);
			applyFrame({ stack: saved.stack, current: saved.current });
		},
		[utils],
	);

	const setTab = useCallback((infoTab: NonNullable<AnimeInfoFrame["infoTab"]>) => {
		if (!current) {
			return;
		}
		applyFrame({ stack, current: { ...current, infoTab } });
	}, []);

	return useMemo(() => ({ open, push, backTo, close, navigateTo, setTab, restore }), [open, push, backTo, close, navigateTo, setTab, restore]);
}

import { t } from "@biyori/translations/react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SettingsCategoryNav, type SettingsCategoryNavItem } from "@/mainview/components/app/settings/settings-category-nav";
import { SettingsPageCardsHost, type SettingsPageCardsUpdate } from "@/mainview/components/app/settings/settings-page-nav";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { matchSettingsNav, settingsCardElementId, settingsCardFromViewport } from "@/mainview/lib/settings-nav";

export function sectionCopy(id: string): { label: string; description: string } {
	switch (id) {
		case "services":
			return { label: t("settings.nav.services.label"), description: t("settings.nav.services.description") };
		case "library":
			return { label: t("settings.nav.library.label"), description: t("settings.nav.library.description") };
		case "application":
			return { label: t("settings.nav.application.label"), description: t("settings.nav.application.description") };
		case "recognition":
			return { label: t("settings.nav.recognition.label"), description: t("settings.nav.recognition.description") };
		case "playback":
			return { label: t("settings.nav.playback.label"), description: t("settings.nav.playback.description") };
		case "sharing":
			return { label: t("settings.nav.sharing.label"), description: t("settings.nav.sharing.description") };
		case "torrents":
			return { label: t("settings.nav.torrents.label"), description: t("settings.nav.torrents.description") };
		case "advanced":
			return { label: t("settings.nav.advanced.label"), description: t("settings.nav.advanced.description") };
		default:
			return { label: id, description: "" };
	}
}

export function childCopy(sectionId: string, childId: string): { label: string; description: string } {
	if (sectionId === "recognition" && childId === "general") {
		return { label: t("settings.nav.recognition.general.label"), description: t("settings.nav.recognition.general.description") };
	}
	if (sectionId === "recognition" && childId === "sources") {
		return { label: t("settings.nav.recognition.sources.label"), description: t("settings.nav.recognition.sources.description") };
	}
	if (sectionId === "torrents" && childId === "general") {
		return { label: t("settings.nav.torrents.general.label"), description: t("settings.nav.torrents.general.description") };
	}
	if (sectionId === "torrents" && childId === "filters") {
		return { label: t("settings.nav.torrents.filters.label"), description: t("settings.nav.torrents.filters.description") };
	}
	if (sectionId === "advanced" && childId === "general") {
		return { label: t("settings.nav.advanced.general.label"), description: t("settings.nav.advanced.general.description") };
	}
	if (sectionId === "advanced" && childId === "cache") {
		return { label: t("settings.nav.advanced.cache.label"), description: t("settings.nav.advanced.cache.description") };
	}
	return { label: childId, description: "" };
}

export function SettingsChrome({ children, overlay }: { children: ReactNode; overlay?: ReactNode }) {
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	const cardSearch = useRouterState({
		select: (state) => {
			const card = (state.location.search as { card?: unknown }).card;
			return typeof card === "string" ? card : "";
		},
	});
	const navigate = useNavigate();
	const { section: active, child: activeChild } = matchSettingsNav(pathname);
	const heading = activeChild && active ? childCopy(active.id, activeChild.id) : active ? sectionCopy(active.id) : undefined;
	const pathRef = useRef(pathname);
	pathRef.current = pathname;
	const [pageCards, setPageCards] = useState<{ path: string; items: SettingsCategoryNavItem[] } | null>(null);
	if (pageCards && pageCards.path !== pathname) {
		setPageCards(null);
	}
	const cards = pageCards?.path === pathname ? pageCards.items : null;
	const cardFromSearch = cards?.some((item) => item.id === cardSearch) ? cardSearch : (cards?.[0]?.id ?? "");
	const [spyPath, setSpyPath] = useState(pathname);
	const [spyCard, setSpyCard] = useState("");
	if (spyPath !== pathname) {
		setSpyPath(pathname);
		setSpyCard("");
	}
	const activeCard = spyCard || cardFromSearch;
	const cardSearchRef = useRef(cardSearch);
	cardSearchRef.current = cardSearch;
	const cardsRef = useRef<HTMLDivElement>(null);

	const applyPageCards = useCallback((update: SettingsPageCardsUpdate) => {
		if (update.path !== pathRef.current) {
			return;
		}
		setPageCards(update.items ? { path: update.path, items: update.items } : null);
	}, []);

	useLayoutEffect(() => {
		if (!cardSearch) {
			return;
		}
		const card = document.getElementById(settingsCardElementId(cardSearch));
		const viewport = cardsRef.current?.closest<HTMLElement>("[data-slot=scroll-area-viewport]");
		if (!card || !viewport) {
			return;
		}
		// scroll only the settings viewport: scrollIntoView also scrolls the overflow-hidden shells above it when the last card can't reach the top
		const top = card.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop - Number.parseFloat(getComputedStyle(card).scrollMarginTop || "0");
		viewport.scrollTo({ top, behavior: "smooth" });
		// a jump that can't move (already at the bottom) fires no scroll event, so mark the clicked tab here
		setSpyCard(cardSearch);
		// flash the card the tab points at, since cards near the end can't reach the top
		card.removeAttribute("data-flash");
		void card.offsetWidth;
		card.setAttribute("data-flash", "");
		card.addEventListener("animationend", () => card.removeAttribute("data-flash"), { once: true });
	}, [cardSearch]);

	// the scroll area outlives settings page changes: a new page starts at the top unless a card link says otherwise
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs on page change, pathname is the trigger
	useLayoutEffect(() => {
		if (cardSearchRef.current) {
			return;
		}
		cardsRef.current?.closest<HTMLElement>("[data-slot=scroll-area-viewport]")?.scrollTo({ top: 0 });
	}, [pathname]);

	useEffect(() => {
		const ids = cards?.map((item) => item.id);
		if (!ids?.length) {
			setSpyCard("");
			return;
		}
		const root = cardsRef.current?.closest("[data-slot='scroll-area-viewport']");
		if (!(root instanceof HTMLElement)) {
			return;
		}
		const onScroll = () => {
			const next = settingsCardFromViewport(ids, root, cardSearchRef.current);
			setSpyCard((prev) => (prev === next ? prev : next));
		};
		onScroll();
		root.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			root.removeEventListener("scroll", onScroll);
		};
	}, [cards]);

	return (
		<SettingsPageCardsHost setCards={applyPageCards}>
			<div className='flex min-h-0 w-full flex-1 flex-col overflow-hidden bg-background text-foreground'>
				<div className='relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'>
					<ScrollArea gutter={false} className='min-h-0 flex-1' viewportClassName='rounded-none pb-20'>
						<div className='sticky top-0 z-10 border-b bg-card/80 py-1 backdrop-blur-md'>
							<div className='mx-auto w-full max-w-3xl px-2'>
								{cards?.length ? (
									<SettingsCategoryNav
										key={pathname}
										layoutId='settings-category-nav'
										aria-label={heading?.label ?? t("settings.nav.title")}
										items={cards}
										value={activeCard}
										onValueChange={(id) => {
											void navigate({
												href: `${pathname}?card=${encodeURIComponent(id)}`,
												replace: true,
											});
										}}
									/>
								) : (
									<div className='flex flex-col gap-0.5 px-2 py-2'>
										<h2 className='text-lg font-semibold tracking-tight'>{heading?.label ?? t("settings.nav.title")}</h2>
										{heading?.description ? <p className='text-sm text-muted-foreground'>{heading.description}</p> : null}
									</div>
								)}
							</div>
						</div>
						<div ref={cardsRef} className='mx-auto flex w-full max-w-3xl flex-col gap-4 p-4'>
							{children}
						</div>
					</ScrollArea>
					{overlay}
				</div>
			</div>
		</SettingsPageCardsHost>
	);
}

import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { RecapCard, RecapCardsBoard, type RecapFormat, type RecapKind, RecapMangaPage } from "@/mainview/components/app/recap/recap-card";
import type { AccountService } from "@/mainview/components/app/shell/account-avatar";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

// typed against RecapKind: a card missing here would render in the story but fail to export
const kindSchema = z.enum({
	intro: "intro",
	bookends: "bookends",
	time: "time",
	genres: "genres",
	topRated: "topRated",
	months: "months",
	studios: "studios",
	taste: "taste",
	rhythm: "rhythm",
	discovery: "discovery",
	themes: "themes",
	fanTitle: "fanTitle",
	summary: "summary",
	cards: "cards",
	manga: "manga",
} satisfies { [Kind in RecapKind | "cards" | "manga"]: Kind });
const formatSchema = z.enum({ story: "story", post: "post" } satisfies { [Format in RecapFormat]: Format });

/** Bare page for the hidden export window: one card at its export size, then the title tells main it can capture. */
export const Route = createFileRoute("/recap-card")({
	staticData: { chrome: "none" },
	validateSearch: z.object({ year: z.number().int(), kind: kindSchema, format: formatSchema, scale: z.number().positive() }),
	component: RecapCardExport,
});

function RecapCardExport() {
	const { year, kind, format, scale } = Route.useSearch();
	const query = trpc.recap.get.useQuery({ year });
	// a year without titles falls back to another one: never export that under this year's name
	// the UI font is a setting: without it the card is drawn in the system font
	const settings = trpc.settings.get.useQuery();
	// the score format: without it the scores are drawn out of 100
	const account = trpc.account.status.useQuery();
	const ready = query.data?.recap?.year === year && !settings.isPending && !account.isPending;

	useEffect(() => {
		if (!ready) {
			return;
		}
		let cancelled = false;
		void (async () => {
			// again while something loads: a failed banner or avatar swaps in its fallback, a font starts loading once its text is laid out
			do {
				await document.fonts.ready;
				await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
				await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			} while (!cancelled && (document.fonts.status === "loading" || [...document.images].some((image) => !image.complete)));
			if (!cancelled) {
				document.title = `recap-ready:${year}:${kind}:${format}`;
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [ready, year, kind, format]);

	const recap = query.data?.recap;
	if (!query.data || !recap) {
		return null;
	}
	const { profile } = query.data;
	const service = query.data.service as AccountService;
	const wide = kind === "cards" || kind === "manga";
	return (
		<div data-export className={cn("group", wide ? "w-[960px]" : "w-[540px]")} style={{ zoom: scale }}>
			{kind === "cards" ? (
				<RecapCardsBoard recap={recap} service={service} profile={profile} />
			) : kind === "manga" ? (
				<RecapMangaPage recap={recap} service={service} profile={profile} />
			) : (
				<RecapCard recap={recap} kind={kind} service={service} profile={profile} format={format} rounded={false} />
			)}
		</div>
	);
}

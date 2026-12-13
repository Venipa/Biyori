import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { animeInfoSearchSchema } from "@/lib/schemas/anime-info-search";
import { anilistSeasonNameSchema } from "@/lib/schemas/seasons";
import { SeasonsPage } from "@/mainview/components/app/seasons/page";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";

export const Route = createFileRoute("/app/seasons")({
	// season + year open a given season (the title page's season link); without them the stored pick is used
	validateSearch: animeInfoSearchSchema.extend({ season: anilistSeasonNameSchema.optional(), year: z.number().int().optional() }),
	// season input depends on stored prefs, so only warm the shared lists
	loader: ({ context }) => {
		void context.utils.anime.listed.prefetch();
		void context.utils.settings.get.prefetch();
	},
	component: () => (
		<PanelBoundary>
			<SeasonsPage />
		</PanelBoundary>
	),
});

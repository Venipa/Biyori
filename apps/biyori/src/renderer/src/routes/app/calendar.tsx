import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { animeInfoSearchSchema } from "@/lib/schemas/anime-info-search";
import { CalendarPage, calendarViewSchema } from "@/mainview/components/app/calendar/page";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";

export const Route = createFileRoute("/app/calendar")({
	// the shown day and view are in the address, so going back from a title returns to the same week; view overrides the stored one
	validateSearch: animeInfoSearchSchema.extend({ date: z.iso.date().optional().catch(undefined), view: calendarViewSchema.optional().catch(undefined) }),
	loader: ({ context }) => {
		void context.utils.anime.listed.prefetch();
		void context.utils.settings.get.prefetch();
	},
	component: () => (
		<PanelBoundary>
			<CalendarPage />
		</PanelBoundary>
	),
});

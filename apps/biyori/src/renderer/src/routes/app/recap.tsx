import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { RecapPage } from "@/mainview/components/app/recap/page";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { RouterError } from "@/mainview/components/app/shared/router-fallback";

export const Route = createFileRoute("/app/recap")({
	validateSearch: z.object({ year: z.number().int().optional(), play: z.boolean().optional() }),
	component: RecapRoute,
	errorComponent: RouterError,
});

function RecapRoute() {
	const { year, play } = Route.useSearch();
	return (
		<PanelBoundary>
			<RecapPage year={year} play={play === true} />
		</PanelBoundary>
	);
}

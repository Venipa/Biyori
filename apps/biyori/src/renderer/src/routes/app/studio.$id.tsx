import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/mainview/components/app/entity/entity-page";
import { entityParams } from "@/mainview/lib/entity-nav";

export const Route = createFileRoute("/app/studio/$id")({
	params: entityParams,
	component: StudioRoute,
});

function StudioRoute() {
	return <EntityPage kind='studio' id={Route.useParams().id} />;
}

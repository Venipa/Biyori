import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/mainview/components/app/entity/entity-page";
import { entityParams } from "@/mainview/lib/entity-nav";

export const Route = createFileRoute("/app/person/$id")({
	params: entityParams,
	component: PersonRoute,
});

function PersonRoute() {
	return <EntityPage kind='person' id={Route.useParams().id} />;
}

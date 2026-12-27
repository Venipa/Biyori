import { createFileRoute } from "@tanstack/react-router";
import { EntityPage } from "@/mainview/components/app/entity/entity-page";
import { entityParams } from "@/mainview/lib/entity-nav";

export const Route = createFileRoute("/app/character/$id")({
	params: entityParams,
	component: CharacterRoute,
});

function CharacterRoute() {
	return <EntityPage kind='character' id={Route.useParams().id} />;
}

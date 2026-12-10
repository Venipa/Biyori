import { createFileRoute } from "@tanstack/react-router";
import { AdvancedPanel } from "@/mainview/components/app/settings/advanced-panel";

export const Route = createFileRoute("/app/settings/advanced/general")({
	component: AdvancedPanel,
});

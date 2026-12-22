import { createFileRoute } from "@tanstack/react-router";
import { PlaybackPanel } from "@/mainview/components/app/settings/playback-panel";

export const Route = createFileRoute("/app/settings/playback")({
	component: PlaybackPanel,
});

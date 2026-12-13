import { createFileRoute } from "@tanstack/react-router";
import { SettingsForm } from "@/mainview/components/app/settings/form-shell";
import { RouterError } from "@/mainview/components/app/shared/router-fallback";
import { PageLoad } from "@/mainview/components/app/shell/page-load";
import { trpc } from "@/mainview/trpc";

export const Route = createFileRoute("/app/settings")({
	component: SettingsLayout,
	errorComponent: RouterError,
});

function SettingsLayout() {
	const settingsQuery = trpc.settings.get.useQuery();
	if (settingsQuery.error) {
		return <RouterError />;
	}
	return (
		// <main> is not a flex box; this column gives the settings scroll area a real height
		<div className='flex h-full min-h-0 flex-col'>
			<PageLoad loading={!settingsQuery.data}>{settingsQuery.data ? <SettingsForm defaultValues={settingsQuery.data} /> : null}</PageLoad>
		</div>
	);
}

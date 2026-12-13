import { createFileRoute, Navigate } from "@tanstack/react-router";
import { OnboardingWizard } from "@/mainview/components/app/onboarding/wizard";
import { RouterError } from "@/mainview/components/app/shared/router-fallback";
import { PageLoad } from "@/mainview/components/app/shell/page-load";
import { trpc } from "@/mainview/trpc";

export const Route = createFileRoute("/onboarding")({
	component: OnboardingPage,
});

function OnboardingPage() {
	const settingsQuery = trpc.settings.get.useQuery();
	if (settingsQuery.data?.onboardingComplete) {
		return <Navigate to='/app/anime-list' />;
	}
	if (settingsQuery.error) {
		return <RouterError />;
	}
	return (
		<PageLoad loading={!settingsQuery.data}>
			<OnboardingWizard />
		</PageLoad>
	);
}

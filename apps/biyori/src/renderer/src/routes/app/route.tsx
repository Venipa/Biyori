import { createFileRoute, Navigate, Outlet, useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { type ReactElement, useEffect } from "react";
import { AnimeDeleteDialog } from "@/mainview/components/app/anime-info/delete-dialog";
import { AppAnimeTitlePage } from "@/mainview/components/app/anime-info/host";
import { WatchConfirmDialog } from "@/mainview/components/app/confirm/watch-dialog";
import { RouterError } from "@/mainview/components/app/shared/router-fallback";
import { PageLoad } from "@/mainview/components/app/shell/page-load";
import { AppSidebar } from "@/mainview/components/app/shell/sidebar";
import { AppStatusBar } from "@/mainview/components/app/shell/status-bar";
import { TooltipProvider } from "@/mainview/components/ui/tooltip";
import { useAnimeInfoOpen } from "@/mainview/lib/anime-info-nav";
import { historyNav } from "@/mainview/lib/history-nav";
import { useAppLiveSync } from "@/mainview/lib/hooks/use-app-live-sync";
import { matchesShortcut, SHORTCUTS } from "@/mainview/lib/shortcut";
import { trpc } from "@/mainview/trpc";

export const Route = createFileRoute("/app")({
	component: MainLayout,
	errorComponent: RouterError,
});

function MainLayout(): ReactElement {
	useBlocker({
		shouldBlockFn: ({ next }) => next.fullPath === "/update",
		enableBeforeUnload: false,
	});
	useAppLiveSync();
	useHistoryButtons();
	const navigate = useNavigate();
	// the tray's "Settings…": same target as the app menu's Settings
	trpc.desktop.onOpenSettings.useSubscription(undefined, { onData: () => void navigate({ to: "/app/settings/services" }) });
	const settingsQuery = trpc.settings.get.useQuery();
	const titleOpen = useAnimeInfoOpen() != null;

	if (settingsQuery.data?.onboardingComplete === false) {
		return <Navigate to='/onboarding' />;
	}

	return (
		<PageLoad loading={settingsQuery.isPending}>
			<TooltipProvider delay={400}>
				<div className='flex min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground'>
					<div className='flex min-h-0 flex-1 overflow-hidden'>
						<AppSidebar />
						<main className='relative min-h-0 min-w-0 flex-1 overflow-hidden'>
							{/* the page under the title page stays mounted (scroll kept) but out of reach */}
							<div className='contents' inert={titleOpen}>
								<Outlet />
							</div>
							<AppAnimeTitlePage />
						</main>
					</div>
					<AppStatusBar />
					<AnimeDeleteDialog />
					<WatchConfirmDialog />
				</div>
			</TooltipProvider>
		</PageLoad>
	);
}

/** Mouse back/forward buttons and Alt+Left/Right walk browser history everywhere (Electron maps neither by itself). */
function useHistoryButtons(): void {
	const router = useRouter();
	useEffect(() => {
		// same rule as the titlebar buttons: never step out of the app's own history
		const step = (forward: boolean) => {
			const nav = historyNav(router.history);
			if (forward ? nav.canForward : nav.canBack) {
				if (forward) {
					router.history.forward();
				} else {
					router.history.back();
				}
			}
		};
		const onMouseUp = (event: MouseEvent) => {
			if (event.button === 3 || event.button === 4) {
				event.preventDefault();
				step(event.button === 4);
			}
		};
		const onKeyDown = (event: KeyboardEvent) => {
			const forward = matchesShortcut(event, SHORTCUTS.forward);
			if (event.defaultPrevented || !(forward || matchesShortcut(event, SHORTCUTS.back))) {
				return;
			}
			event.preventDefault();
			step(forward);
		};
		window.addEventListener("mouseup", onMouseUp);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("mouseup", onMouseUp);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [router]);
}

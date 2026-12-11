import { createFileRoute, Outlet } from "@tanstack/react-router";
import { HomeLayout } from "fumadocs-ui/layouts/home";
import { Footer } from "@/components/footer";
import { SiteHeader } from "@/components/site-header";
import { baseOptions } from "@/lib/layout.shared";

export const Route = createFileRoute("/_home")({
	component: Layout,
});

function Layout() {
	const options = baseOptions();

	return (
		// Match home content / footer (`max-w-6xl` = 72rem)
		<HomeLayout {...options} nav={{ ...options.nav, enabled: false }} className='dark [--fd-layout-width:72rem]'>
			<SiteHeader />
			<Outlet />
			<Footer />
		</HomeLayout>
	);
}

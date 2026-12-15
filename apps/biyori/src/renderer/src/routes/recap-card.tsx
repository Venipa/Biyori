import { createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";
import { RecapCard } from "@/mainview/components/app/recap/recap-card";
import type { AccountService } from "@/mainview/components/app/shell/account-avatar";
import { trpc } from "@/mainview/trpc";

const kindSchema = z.enum(["intro", "time", "genres", "topRated", "months", "studios", "summary"]);

/** Bare page for the hidden export window: one card at 540 px, then the title tells main it can capture. */
export const Route = createFileRoute("/recap-card")({
	staticData: { chrome: "none" },
	validateSearch: z.object({ year: z.number().int(), kind: kindSchema, format: z.enum(["story", "post"]) }),
	component: RecapCardExport,
});

function RecapCardExport() {
	const { year, kind, format } = Route.useSearch();
	const query = trpc.recap.get.useQuery({ year });
	const accounts = trpc.account.list.useQuery();
	const ready = query.data !== undefined && accounts.data !== undefined;

	useEffect(() => {
		if (!ready) {
			return;
		}
		let cancelled = false;
		void (async () => {
			await document.fonts.ready;
			await Promise.all([...document.images].map((image) => (image.complete ? undefined : image.decode().catch(() => undefined))));
			await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			if (!cancelled) {
				document.title = `recap-ready:${year}:${kind}:${format}`;
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [ready, year, kind, format]);

	const recap = query.data?.recap;
	if (!recap) {
		return null;
	}
	return (
		<div className='w-[540px]'>
			<RecapCard
				recap={recap}
				kind={kind}
				service={(query.data?.service ?? "anilist") as AccountService}
				username={accounts.data?.find((account) => account.active)?.username ?? ""}
				format={format}
				rounded={false}
			/>
		</div>
	);
}

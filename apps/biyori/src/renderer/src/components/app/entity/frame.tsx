import { useTranslation } from "@biyori/translations/react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { ArrowLeftIcon, ExternalLinkIcon } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { isHttpUrl } from "@/lib/http-url";
import type { CreditSort, CreditTab, EntityDate, StudioSort } from "@/lib/schemas/entity";
import { CommunityHtml } from "@/mainview/components/app/shared/community-html";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { Button } from "@/mainview/components/ui/button";
import { Image } from "@/mainview/components/ui/image";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import type { EntityKind } from "@/mainview/lib/entity-nav";
import { stepHistory } from "@/mainview/lib/history-nav";
import { cn } from "@/mainview/lib/utils";

// no refetch on focus: it would ask again for every page loaded with Show more, against AniList's 30 a minute
export const ENTITY_QUERY = { staleTime: 5 * 60_000, retry: false, refetchOnWindowFocus: false, placeholderData: undefined } as const;

type View = { tab?: CreditTab; sort: StudioSort | CreditSort; onList: boolean; producer: boolean; top: number };

// by history entry, for the session: Back and Forward bring the page back as it was left
const places = new Map<string, View>();

/** Filters and scroll position of one entity page. `ready` says the list is there to scroll. */
export function useEntityPlace(kind: EntityKind, id: number) {
	const path = `/app/${kind}/${id}`;
	const entry = useRouterState({ select: (state) => (state.location.pathname === path ? state.location.state.__TSR_key : undefined) });
	const producer = useRouterState({ select: (state) => !!state.location.state.entityProducer });
	const [view, setView] = useState<View>(() => places.get(entry ?? "") ?? { sort: "newest", onList: false, producer, top: 0 });
	const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
	const [ready, setReady] = useState(false);
	const latest = useRef(view);
	const entries = useRef(new Set<string>());
	const restored = useRef(false);
	latest.current = { ...view, top: latest.current.top };
	if (entry) {
		// a title opened over this page adds entries of its own
		entries.current.add(entry);
	}

	useEffect(
		() => () => {
			for (const key of entries.current) {
				places.set(key, latest.current);
			}
		},
		[],
	);

	useLayoutEffect(() => {
		if (!viewport || !ready) {
			return;
		}
		if (!restored.current) {
			restored.current = true;
			viewport.scrollTop = latest.current.top;
		}
		const remember = () => {
			latest.current.top = viewport.scrollTop;
		};
		viewport.addEventListener("scroll", remember, { passive: true });
		return () => viewport.removeEventListener("scroll", remember);
	}, [viewport, ready]);

	/** A changed tab, sort or filter starts over at the top. */
	const change = (patch: Partial<Omit<View, "top">>) => {
		latest.current.top = 0;
		if (viewport) {
			viewport.scrollTop = 0;
		}
		setView((current) => ({ ...current, ...patch }));
	};

	return { view, change, viewportRef: setViewport, setReady };
}

/** The side column with Back, and the list beside it; stacked in a narrow window. `short`: a column without a portrait. */
export function EntityFrame({ column, short = false, children }: { column: ReactNode; short?: boolean; children: ReactNode }) {
	const { t } = useTranslation();
	const router = useRouter();
	return (
		<div className='@container/entity flex h-full min-h-0 flex-col'>
			<div className='flex min-h-0 flex-1 @max-[44rem]/entity:flex-col'>
				<div
					className={cn(
						"w-[260px] shrink-0 border-r @max-[44rem]/entity:w-full @max-[44rem]/entity:border-r-0 @max-[44rem]/entity:border-b",
						short ? "@max-[44rem]/entity:h-42" : "@max-[44rem]/entity:h-52",
					)}>
					<ScrollArea gutter={false}>
						<div className='flex flex-col items-start gap-3 p-4'>
							<Button type='button' variant='outline' size='sm' onClick={() => stepHistory(router.history, false)}>
								<ArrowLeftIcon data-icon='inline-start' />
								{t("common.back")}
							</Button>
							{column}
						</div>
					</ScrollArea>
				</div>
				<div className='flex min-h-0 min-w-0 flex-1 flex-col'>
					<PanelBoundary>{children}</PanelBoundary>
				</div>
			</div>
		</div>
	);
}

export function AnilistButton({ url }: { url: string }) {
	const { t } = useTranslation();
	return isHttpUrl(url) ? (
		<Button type='button' variant='outline' size='sm' onClick={() => void desktopRpc.request.openExternal({ url })}>
			{t("community.openOnAnilist")}
			<ExternalLinkIcon data-icon='inline-end' />
		</Button>
	) : null;
}

export type Fact = { label: string; value: ReactNode };

/** Portrait, names, the facts that exist, biography. Without `loaded` only the name from the link shows. */
export function Profile({
	name,
	loaded,
	failed,
	action,
}: {
	name: string;
	failed: boolean;
	action?: ReactNode;
	loaded: { imageUrl: string; native: string; line?: string; facts: (Fact | false | null)[]; descriptionHtml: string; siteUrl: string } | undefined;
}) {
	const facts = loaded?.facts.filter((fact): fact is Fact => !!fact) ?? [];
	return (
		<div className='flex w-full flex-col gap-3 @max-[44rem]/entity:flex-row'>
			<div className='aspect-2/3 w-full shrink-0 self-start overflow-hidden rounded-md bg-muted @max-[44rem]/entity:w-20'>
				{!loaded ? failed ? null : <Skeleton className='size-full' /> : loaded.imageUrl ? <Image src={loaded.imageUrl} alt='' className='size-full' /> : null}
			</div>
			<div className='flex min-w-0 flex-1 flex-col items-start gap-2 select-text'>
				<div>
					<h1 className='text-xl font-bold tracking-tight wrap-anywhere'>{name}</h1>
					{loaded?.native && loaded.native !== name ? <p className='text-sm text-muted-foreground wrap-anywhere'>{loaded.native}</p> : null}
					{loaded?.line ? <p className='text-xs text-muted-foreground'>{loaded.line}</p> : null}
				</div>
				{action}
				{loaded ? (
					<>
						{facts.length > 0 ? (
							<dl className='flex flex-col gap-0.5 text-xs @max-[44rem]/entity:flex-row @max-[44rem]/entity:flex-wrap @max-[44rem]/entity:gap-x-3'>
								{facts.map((fact) => (
									<div key={fact.label} className='flex flex-wrap items-center gap-x-1.5'>
										<dt className='text-muted-foreground'>{fact.label}</dt>
										<dd className='font-medium'>{fact.value}</dd>
									</div>
								))}
							</dl>
						) : null}
						{loaded.descriptionHtml ? <Biography html={loaded.descriptionHtml} /> : null}
						<AnilistButton url={loaded.siteUrl} />
					</>
				) : (
					!failed && [0, 1, 2, 3].map((key) => <Skeleton key={key} className='h-4 w-full' />)
				)}
			</div>
		</div>
	);
}

function Biography({ html }: { html: string }) {
	const { t } = useTranslation();
	const box = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [long, setLong] = useState(false);
	useEffect(() => {
		const inner = content.current;
		if (!inner || open) {
			return;
		}
		// pictures in the text arrive late and change the height
		const observer = new ResizeObserver(() => setLong(inner.offsetHeight > (box.current?.clientHeight ?? 0) + 1));
		observer.observe(inner);
		return () => observer.disconnect();
	}, [open]);
	return (
		<div className='w-full'>
			{/* a link reached by keyboard must not stay cut off */}
			<div ref={box} className={cn("overflow-hidden", !open && "max-h-40")} onFocusCapture={() => setOpen(true)}>
				<div ref={content}>
					<CommunityHtml html={html} className='text-sm leading-relaxed' />
				</div>
			</div>
			{long ? (
				<Button type='button' variant='link' size='sm' className='h-auto px-0' aria-expanded={open} onClick={() => setOpen(!open)}>
					{open ? t("anime.showLess") : t("anime.showMore")}
				</Button>
			) : null}
		</div>
	);
}

/** Only the parts AniList knows. */
export function formatEntityDate({ year, month, day }: EntityDate): string {
	return new Intl.DateTimeFormat(undefined, {
		timeZone: "UTC",
		year: year ? "numeric" : undefined,
		month: month ? "short" : undefined,
		day: month && day ? "numeric" : undefined,
	}).format(Date.UTC(year ?? 2000, (month ?? 1) - 1, day ?? 1));
}

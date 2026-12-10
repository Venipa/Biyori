import { useTranslation } from "@biyori/translations/react";
import { ZoomInIcon, ZoomOutIcon } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { APP_TOOLBAR_HEIGHT } from "@/mainview/components/app/shell/toolbar";
import { Button } from "@/mainview/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/mainview/components/ui/context-menu";
import { Lightbox, LightboxContent, LightboxFooter, LightboxTitle } from "@/mainview/components/ui/lightbox";
import { cn } from "@/mainview/lib/utils";
import { panView, ZOOM_RESET, type ZoomBounds, type ZoomView, zoomView } from "@/mainview/lib/zoom-view";
import { trpc } from "@/mainview/trpc";

function zoomBounds(rect: DOMRect): ZoomBounds {
	return { width: rect.width, height: rect.height, viewWidth: window.innerWidth, viewHeight: window.innerHeight - APP_TOOLBAR_HEIGHT };
}

export function AnimeInfoPoster({ id, title, coverUrl }: { id: number; title: string; coverUrl: string }) {
	const { t } = useTranslation();
	const [lightbox, setLightboxOpen] = useState(false);
	const [view, setView] = useState<ZoomView>(ZOOM_RESET);
	const [frame, setFrame] = useState<HTMLDivElement | null>(null);
	const drag = useRef<{ x: number; y: number } | null>(null);
	const setLightbox = (open: boolean) => {
		setLightboxOpen(open);
		if (!open) {
			setView(ZOOM_RESET);
		}
	};
	const zoomBy = (factor: number, clientX?: number, clientY?: number) => {
		if (!frame) {
			return;
		}
		const rect = frame.getBoundingClientRect();
		const cx = clientX === undefined ? 0 : clientX - (rect.left + rect.width / 2);
		const cy = clientY === undefined ? 0 : clientY - (rect.top + rect.height / 2);
		setView((current) => zoomView(current, factor, cx, cy, zoomBounds(rect)));
	};
	const zoomByRef = useRef(zoomBy);
	zoomByRef.current = zoomBy;

	// wheel and touchpad pinch (ctrl+wheel in Chromium); React's onWheel is passive and can't stop the page zoom/scroll
	useEffect(() => {
		if (!frame) {
			return;
		}
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			zoomByRef.current(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.002)), event.clientX, event.clientY);
		};
		frame.addEventListener("wheel", onWheel, { passive: false });
		return () => frame.removeEventListener("wheel", onWheel);
	}, [frame]);

	const onZoomKey = (event: KeyboardEvent) => {
		if (event.ctrlKey || event.metaKey || event.altKey) {
			return;
		}
		if (event.key === "+" || event.key === "=") {
			zoomBy(1.25);
		} else if (event.key === "-") {
			zoomBy(0.8);
		} else if (event.key === "0") {
			setView(ZOOM_RESET);
		} else {
			return;
		}
		event.preventDefault();
	};
	const onPanStart = (event: PointerEvent<HTMLDivElement>) => {
		if (view.scale === 1 || event.button !== 0) {
			return;
		}
		event.currentTarget.setPointerCapture(event.pointerId);
		drag.current = { x: event.clientX, y: event.clientY };
	};
	const onPanMove = (event: PointerEvent<HTMLDivElement>) => {
		const last = drag.current;
		if (!last || !frame) {
			return;
		}
		drag.current = { x: event.clientX, y: event.clientY };
		const rect = frame.getBoundingClientRect();
		setView((current) => panView(current, event.clientX - last.x, event.clientY - last.y, zoomBounds(rect)));
	};
	const onPanEnd = () => {
		drag.current = null;
	};
	const savePoster = trpc.covers.save.useMutation();
	const copyPoster = trpc.covers.copy.useMutation();
	const hasPoster = coverUrl.trim().length > 0;
	const alt = t("nowPlaying.keyArt", { title });

	const saveAs = () => {
		if (!hasPoster) {
			return;
		}
		void savePoster.mutateAsync({
			animeId: id,
			kind: "cover",
			coverUrl,
			title,
		});
	};

	const copyImage = () => {
		if (!hasPoster) {
			return;
		}
		void copyPoster.mutateAsync({
			animeId: id,
			kind: "cover",
			coverUrl,
		});
	};

	const copyUrl = () => {
		if (!hasPoster) {
			return;
		}
		void navigator.clipboard.writeText(coverUrl);
	};

	const openUrl = () => {
		if (!hasPoster) {
			return;
		}
		void desktopRpc.request.openExternal({ url: coverUrl });
	};

	const posterButton = (
		<button
			type='button'
			className='aspect-2/3 w-full cursor-zoom-in overflow-hidden rounded-md border bg-muted shadow-md ring-1 ring-foreground/10 disabled:cursor-default'
			aria-label={t("anime.viewPoster")}
			disabled={!hasPoster}
			onClick={() => {
				if (hasPoster) {
					setLightbox(true);
				}
			}}>
			<AnimeCover id={id} coverUrl={coverUrl || undefined} alt={alt} width={224} height={336} className='size-full' />
		</button>
	);

	return (
		<>
			<ContextMenu>
				<ContextMenuTrigger render={posterButton} />
				<ContextMenuContent className='min-w-48'>
					<ContextMenuItem
						onClick={() => {
							setLightbox(true);
						}}>
						{t("anime.viewPoster")}
					</ContextMenuItem>
					<ContextMenuItem onClick={saveAs}>{t("anime.savePosterAs")}</ContextMenuItem>
					<ContextMenuItem onClick={copyImage}>{t("anime.copyPoster")}</ContextMenuItem>
					<ContextMenuSeparator />
					<ContextMenuItem onClick={copyUrl}>{t("anime.copyPosterUrl")}</ContextMenuItem>
					<ContextMenuItem onClick={openUrl}>{t("anime.openPosterUrl")}</ContextMenuItem>
				</ContextMenuContent>
			</ContextMenu>
			<Lightbox open={lightbox} onOpenChange={setLightbox}>
				<LightboxContent
					// fills the area under the title bar so the zoomed poster can grow past its frame but never over the toolbar
					className='inset-x-0 bottom-0 w-auto max-w-none translate-x-0 translate-y-0 justify-center overflow-hidden'
					style={{ top: `${APP_TOOLBAR_HEIGHT}px` }}
					onKeyDown={onZoomKey}
					onClick={(event) => {
						if (event.target === event.currentTarget) {
							setLightbox(false);
						}
					}}>
					<LightboxTitle className='sr-only'>{alt}</LightboxTitle>
					<div
						ref={setFrame}
						className={cn("aspect-2/3 max-h-[min(80vh,40rem)] w-[min(100%,24rem)] touch-none", view.scale > 1 && "cursor-grab active:cursor-grabbing")}
						onPointerDown={onPanStart}
						onPointerMove={onPanMove}
						onPointerUp={onPanEnd}
						onPointerCancel={onPanEnd}
						onDoubleClick={() => setView(ZOOM_RESET)}>
						<div
							className={cn("size-full", !drag.current && "transition-transform duration-100")}
							style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}>
							<AnimeCover id={id} coverUrl={coverUrl || undefined} alt={alt} className='pointer-events-none size-full select-none' />
						</div>
					</div>
					<LightboxFooter className='absolute bottom-6 left-1/2 z-10 -translate-x-1/2 gap-3 rounded-xl bg-neutral-950/50 px-4 py-2.5 shadow-lg ring-1 ring-white/10 backdrop-blur-xl'>
						<Button
							type='button'
							variant='ghost'
							size='icon'
							className='text-white hover:bg-white/10 hover:text-white'
							aria-label={t("anime.zoomOut")}
							title={`${t("anime.zoomOut")} (-)`}
							disabled={view.scale === 1}
							onClick={() => zoomBy(0.8)}>
							<ZoomOutIcon />
						</Button>
						<span className='w-12 text-center text-xs text-white/70 tabular-nums'>{Math.round(view.scale * 100)}%</span>
						<Button
							type='button'
							variant='ghost'
							size='icon'
							className='text-white hover:bg-white/10 hover:text-white'
							aria-label={t("anime.zoomIn")}
							title={`${t("anime.zoomIn")} (+)`}
							disabled={view.scale >= 5}
							onClick={() => zoomBy(1.25)}>
							<ZoomInIcon />
						</Button>
						<Button type='button' variant='ghost' className='text-white hover:bg-white/10 hover:text-white' loading={savePoster.isPending} onClick={saveAs}>
							{t("anime.savePosterAs")}
						</Button>
					</LightboxFooter>
				</LightboxContent>
			</Lightbox>
		</>
	);
}

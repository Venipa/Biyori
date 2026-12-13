import { ZoomIn, ZoomOut } from "lucide-react";
import { animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion } from "motion/react";
import { Component, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

const MAX_ZOOM = 5;
const STEP = 1.25;
const DOUBLE_TAP_ZOOM = 2.5;
const TAP_MS = 300;
const PULL_CLOSE_PX = 120;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

class ViewerBoundary extends Component<{ onClose: () => void; children: ReactNode }, { failed: boolean }> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	componentDidCatch(error: unknown) {
		console.error("image viewer failed", error);
	}
	render() {
		if (!this.state.failed) return this.props.children;
		return (
			<div role='alert' className='fixed inset-x-0 bottom-6 z-50 mx-auto w-fit rounded-lg border bg-fd-card px-4 py-2 text-sm shadow-lg'>
				Couldn't open the image.{" "}
				<button type='button' className='underline' onClick={this.props.onClose}>
					Close
				</button>
			</div>
		);
	}
}

function Viewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const stage = useRef<HTMLDivElement>(null);
	const img = useRef<HTMLImageElement>(null);
	const scale = useMotionValue(1);
	const x = useMotionValue(0);
	const y = useMotionValue(0);
	const reduce = useReducedMotion();
	const [zoom, setZoom] = useState(1);
	useMotionValueEvent(scale, "change", setZoom);
	const pointers = useRef(new Map<number, { x: number; y: number }>());
	const g = useRef({ moved: 0, pull: 0, onImage: false, tap: { t: 0, x: 0, y: 0 } });

	/** Sets the transform, keeping the zoomed image from being dragged past its edges. */
	const place = (s: number, tx: number, ty: number, smooth = false) => {
		const el = img.current;
		if (!el) return;
		const n = clamp(s, 1, MAX_ZOOM);
		const bx = Math.max(0, (el.offsetWidth * n - innerWidth) / 2);
		const by = Math.max(0, (el.offsetHeight * n - innerHeight) / 2);
		const next = [n, clamp(tx, -bx, bx), clamp(ty, -by, by)] as const;
		const values = [scale, x, y];
		values.forEach((v, i) => {
			if (smooth && !reduce) animate(v, next[i], { duration: 0.1, ease: "easeOut" });
			else v.set(next[i]);
		});
	};
	/** Zooms to `next` while the screen point (px, py) stays under the finger or cursor. */
	const zoomAt = (next: number, px = innerWidth / 2, py = innerHeight / 2, smooth = false) => {
		const cur = scale.get();
		const n = clamp(next, 1, MAX_ZOOM);
		const qx = (px - innerWidth / 2 - x.get()) / cur;
		const qy = (py - innerHeight / 2 - y.get()) / cur;
		place(n, px - innerWidth / 2 - n * qx, py - innerHeight / 2 - n * qy, smooth);
	};

	useEffect(() => {
		if (!dialog.current?.open) {
			dialog.current?.showModal();
			dialog.current?.focus();
		}
		const el = stage.current;
		const onWheel = (e: WheelEvent) => {
			e.preventDefault();
			zoomAt(scale.get() * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
		};
		// non-passive so the wheel zooms the image instead of scrolling the page
		el?.addEventListener("wheel", onWheel, { passive: false });
		return () => el?.removeEventListener("wheel", onWheel);
	});

	const pair = () => {
		const [a, b] = [...pointers.current.values()];
		return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
	};
	const down = (e: PointerEvent) => {
		// read before capture: once captured, later events report the stage as their target
		g.current.onImage = e.target === img.current;
		e.currentTarget.setPointerCapture(e.pointerId);
		pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
		g.current.moved = 0;
		g.current.pull = 0;
	};
	const move = (e: PointerEvent) => {
		const prev = pointers.current.get(e.pointerId);
		if (!prev) return;
		const dx = e.clientX - prev.x;
		const dy = e.clientY - prev.y;
		g.current.moved += Math.abs(dx) + Math.abs(dy);
		if (pointers.current.size === 2) {
			const before = pair();
			pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
			const after = pair();
			if (before.d > 0) zoomAt(scale.get() * (after.d / before.d), after.mx, after.my);
			place(scale.get(), x.get() + after.mx - before.mx, y.get() + after.my - before.my);
			return;
		}
		pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pointers.current.size !== 1) return;
		if (scale.get() > 1) place(scale.get(), x.get() + dx, y.get() + dy);
		else {
			// not zoomed: dragging down pulls the image away to close
			g.current.pull += dy;
			y.set(Math.max(0, g.current.pull));
		}
	};
	const up = (e: PointerEvent, cancelled = false) => {
		const wasSingle = pointers.current.size === 1;
		pointers.current.delete(e.pointerId);
		if (!wasSingle) return;
		if (scale.get() <= 1 && y.get() > 0) {
			if (!cancelled && g.current.pull > PULL_CLOSE_PX) return dialog.current?.close();
			place(1, 0, 0, true);
		}
		if (cancelled || g.current.moved > 8) return;
		const now = e.timeStamp;
		const last = g.current.tap;
		if (now - last.t < TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 30) {
			g.current.tap.t = 0;
			zoomAt(scale.get() > 1 ? 1 : DOUBLE_TAP_ZOOM, e.clientX, e.clientY, true);
		} else if (!g.current.onImage && scale.get() <= 1) dialog.current?.close();
		else g.current.tap = { t: now, x: e.clientX, y: e.clientY };
	};

	// same look as the desktop app's poster viewer (anime info > poster)
	const tool =
		"inline-flex size-8 items-center justify-center rounded-lg text-white outline-none transition-all hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-white/50 active:translate-y-px disabled:pointer-events-none disabled:opacity-50";
	return (
		<dialog
			ref={dialog}
			aria-label={alt || "Image"}
			tabIndex={-1}
			onClose={onClose}
			onKeyDown={(e) => {
				if (e.ctrlKey || e.metaKey || e.altKey) return;
				if (e.key === "+" || e.key === "=") zoomAt(scale.get() * STEP, undefined, undefined, true);
				else if (e.key === "-") zoomAt(scale.get() / STEP, undefined, undefined, true);
				else if (e.key === "0") place(1, 0, 0, true);
			}}
			className='fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none overflow-hidden bg-black/55 p-0 text-sm text-white outline-none backdrop-blur-sm transition-opacity duration-150 backdrop:bg-transparent starting:open:opacity-0'>
			<div
				ref={stage}
				className='grid size-full touch-none place-items-center select-none'
				onPointerDown={down}
				onPointerMove={move}
				onPointerUp={(e) => up(e)}
				onPointerCancel={(e) => up(e, true)}>
				<div className='transition-transform duration-150 starting:scale-95'>
					<motion.img
						ref={img}
						src={src}
						alt={alt}
						draggable={false}
						style={{ x, y, scale }}
						className={cn("max-h-[92dvh] max-w-[96dvw] object-contain", zoom > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
					/>
				</div>
			</div>
			<div className='absolute bottom-6 left-1/2 z-10 flex -translate-x-1/2 items-center justify-center gap-3 rounded-xl bg-neutral-950/50 px-4 py-2.5 shadow-lg ring-1 ring-white/10 backdrop-blur-xl'>
				<button
					type='button'
					className={tool}
					aria-label='Zoom out'
					title='Zoom out (-)'
					disabled={zoom <= 1}
					onClick={() => zoomAt(scale.get() / STEP, undefined, undefined, true)}>
					<ZoomOut className='size-4' />
				</button>
				<span className='w-12 text-center text-xs text-white/70 tabular-nums' aria-live='polite'>
					{Math.round(zoom * 100)}%
				</span>
				<button
					type='button'
					className={tool}
					aria-label='Zoom in'
					title='Zoom in (+)'
					disabled={zoom >= MAX_ZOOM}
					onClick={() => zoomAt(scale.get() * STEP, undefined, undefined, true)}>
					<ZoomIn className='size-4' />
				</button>
			</div>
		</dialog>
	);
}

/** Wraps an image so a click opens it full screen with zoom: buttons, + / - / 0 keys, wheel, pinch, drag and double tap; Esc, a tap outside or pulling down closes. */
export function Zoomable({ src, alt, className, children }: { src: string; alt: string; className?: string; children: ReactNode }) {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	return (
		<>
			<button
				type='button'
				onClick={() => setOpen(true)}
				aria-label={alt ? `Enlarge: ${alt}` : "Enlarge image"}
				className={cn("block cursor-zoom-in rounded-[inherit] text-left", className)}>
				{children}
			</button>
			{open &&
				createPortal(
					<ViewerBoundary onClose={close}>
						<Viewer src={src} alt={alt} onClose={close} />
					</ViewerBoundary>,
					document.body,
				)}
		</>
	);
}

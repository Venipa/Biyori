export type ZoomView = { scale: number; x: number; y: number };

export const ZOOM_RESET: ZoomView = { scale: 1, x: 0, y: 0 };
const MAX_SCALE = 5;

/** Frame and viewport sizes; the zoomed image may grow past its frame up to the viewport. */
export type ZoomBounds = { width: number; height: number; viewWidth: number; viewHeight: number };

/** Keeps the image inside the viewport while it fits, and once it is bigger lets it pan until its edges reach the viewport edges (frame assumed centred). */
function clampPan(view: ZoomView, { width, height, viewWidth, viewHeight }: ZoomBounds): ZoomView {
	const maxX = Math.abs(view.scale * width - viewWidth) / 2;
	const maxY = Math.abs(view.scale * height - viewHeight) / 2;
	return { scale: view.scale, x: Math.min(maxX, Math.max(-maxX, view.x)), y: Math.min(maxY, Math.max(-maxY, view.y)) };
}

/** Zooms by factor around a point given relative to the frame centre, so that point stays under the cursor. */
export function zoomView(view: ZoomView, factor: number, cx: number, cy: number, bounds: ZoomBounds): ZoomView {
	const scale = Math.min(MAX_SCALE, Math.max(1, view.scale * factor));
	if (scale === 1) {
		return ZOOM_RESET;
	}
	const k = scale / view.scale;
	return clampPan({ scale, x: cx - (cx - view.x) * k, y: cy - (cy - view.y) * k }, bounds);
}

export function panView(view: ZoomView, dx: number, dy: number, bounds: ZoomBounds): ZoomView {
	return clampPan({ scale: view.scale, x: view.x + dx, y: view.y + dy }, bounds);
}

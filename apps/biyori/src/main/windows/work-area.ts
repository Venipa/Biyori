export type WorkAreaRect = {
	x: number;
	y: number;
	width: number;
	height: number;
};

export type WindowSize = {
	width: number;
	height: number;
	minWidth?: number;
	minHeight?: number;
};

export function clampRectToWorkArea(bounds: WorkAreaRect, workArea: WorkAreaRect): WorkAreaRect {
	const width = Math.min(Math.max(1, bounds.width), workArea.width);
	const height = Math.min(Math.max(1, bounds.height), workArea.height);
	return {
		x: Math.min(Math.max(bounds.x, workArea.x), workArea.x + workArea.width - width),
		y: Math.min(Math.max(bounds.y, workArea.y), workArea.y + workArea.height - height),
		width,
		height,
	};
}

/**
 * A window that can fit the work area: the requested size shrunk to it, and the minimums capped to it.
 * The window manager refuses to maximize a window whose minimum size is larger than the work area, so an
 * uncapped 800 px minimum leaves a 960 px window taller than the screen on scaled laptop displays.
 */
export function fitWindowSize(size: WindowSize, workArea: WorkAreaRect): WindowSize {
	if (workArea.width <= 0 || workArea.height <= 0) {
		return size;
	}
	const minWidth = Math.min(size.minWidth ?? 0, workArea.width);
	const minHeight = Math.min(size.minHeight ?? 0, workArea.height);
	return {
		width: Math.max(minWidth, Math.min(size.width, workArea.width)),
		height: Math.max(minHeight, Math.min(size.height, workArea.height)),
		...(size.minWidth === undefined ? {} : { minWidth }),
		...(size.minHeight === undefined ? {} : { minHeight }),
	};
}

type Maximizable = { isVisible(): boolean; maximize(): void; once(event: "show", listener: () => void): unknown };

/**
 * `maximize()` also shows a hidden window, so the main window used to appear behind the splash as soon as it was created.
 * Returns whether the window still waits to be maximized.
 */
export function maximizeOnceShown(win: Maximizable): () => boolean {
	if (win.isVisible()) {
		win.maximize();
		return () => false;
	}
	let waiting = true;
	win.once("show", () => {
		waiting = false;
		win.maximize();
	});
	return () => waiting;
}

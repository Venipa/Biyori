import { logger } from "@biyori/logger";
import { type BrowserWindow, type Rectangle, screen } from "electron";
import { z } from "zod";
import { createYmlStore } from "../lib/store/createYmlStore";
import { clampRectToWorkArea, maximizeOnceShown } from "./work-area";

const windowStateSchema = (defaults: { width: number; height: number }) =>
	z.object({
		x: z.number().optional(),
		y: z.number().optional(),
		width: z.number().default(defaults.width),
		height: z.number().default(defaults.height),
		maximized: z.boolean().optional().default(false),
	});
type SavedWindowState = z.infer<ReturnType<typeof windowStateSchema>>;

const log = logger.child("window-state");

export function clampBoundsToWorkArea(bounds: Rectangle): Rectangle {
	return clampRectToWorkArea(bounds, screen.getDisplayMatching(bounds).workArea);
}

export function clampWindowToWorkArea(win: BrowserWindow): void {
	if (win.isDestroyed() || win.isMinimized() || win.isMaximized() || win.isFullScreen()) {
		return;
	}
	const current = win.getBounds();
	const next = clampBoundsToWorkArea(current);
	if (next.x === current.x && next.y === current.y && next.width === current.width && next.height === current.height) {
		return;
	}
	win.setBounds(next);
}

export function attachWindowState(win: BrowserWindow, name: string, defaults: { width: number; height: number }): void {
	const schema = windowStateSchema(defaults);
	const store = createYmlStore<SavedWindowState>(`window-state-${name}`, { ext: ".yml", zodSchema: schema });
	const storeValues = store.store;
	const restored: SavedWindowState = schema.parse(storeValues);
	const bounds: Rectangle = {
		x: restored.x ?? 0,
		y: restored.y ?? 0,
		width: restored.width,
		height: restored.height,
	};
	const display = screen.getDisplayMatching(bounds);

	if (typeof restored.x === "number" && typeof restored.y === "number") {
		win.setBounds(clampRectToWorkArea(bounds, display.workArea));
	} else {
		win.setSize(restored.width, restored.height);
		clampWindowToWorkArea(win);
	}

	let waitsToMaximize = (): boolean => false;
	// A window as tall as the screen does not fit under the panel: Wayland reports the whole screen as the
	// work area, so clamping leaves the title bar (or the bottom edge) under it. Maximize works it out.
	if (restored.maximized || restored.height >= display.workArea.height) {
		waitsToMaximize = maximizeOnceShown(win);
	}

	const save = (): void => {
		if (win.isDestroyed()) {
			return;
		}
		const next: SavedWindowState = {
			...restored,
			maximized: waitsToMaximize() || win.isMaximized(),
		};
		// the size it un-maximizes to, also while maximized or minimized
		const bounds = win.getNormalBounds();
		next.x = bounds.x;
		next.y = bounds.y;
		next.width = bounds.width;
		next.height = bounds.height;
		// The store rejects undefined values; x/y stay unset until the window has a normal position.
		store.set({
			...(next.x === undefined || next.y === undefined ? {} : { x: next.x, y: next.y }),
			width: next.width,
			height: next.height,
			maximized: next.maximized,
		});
		log.debug("save", name, next);
	};

	win.on("close", save);
	// tray quit, relaunch and update install end with destroy(), which sends no "close": keep the file current while the window changes
	let pending: ReturnType<typeof setTimeout> | null = null;
	const saveSoon = (): void => {
		if (pending) {
			clearTimeout(pending);
		}
		pending = setTimeout(() => {
			pending = null;
			save();
		}, 500);
	};
	win.on("resize", saveSoon);
	win.on("move", saveSoon);
	win.on("maximize", saveSoon);
	win.on("unmaximize", saveSoon);
	win.on("closed", () => {
		if (pending) {
			clearTimeout(pending);
		}
	});
}

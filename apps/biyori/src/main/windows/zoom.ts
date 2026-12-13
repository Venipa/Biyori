import { type BrowserWindow, type Display, type Event, type Input, screen } from "electron";
import { loadAppSettings, subscribeSettings } from "../settings";
import { clampWindowToWorkArea } from "./state";

const ZOOM_KEYS = new Set(["+", "-", "=", "0", "Add", "Subtract", "NumpadAdd", "NumpadSubtract"]);

const DPI_METRICS = new Set(["scaleFactor", "bounds"]);

export function uiZoomToFactor(percent: number): number {
	return percent / 100;
}

/** Unsaved zoom shown while the settings form has a different value; focus/restore re-apply it instead of the saved one. */
const previewZoom = new WeakMap<BrowserWindow, number>();

function wantedZoom(win: BrowserWindow): number {
	return previewZoom.get(win) ?? loadAppSettings().uiZoom;
}

export function setZoomPreview(win: BrowserWindow, percent: number | null): void {
	if (percent === null) {
		previewZoom.delete(win);
	} else {
		previewZoom.set(win, percent);
	}
	applyUiZoom(win);
}

function applyUiZoom(win: BrowserWindow, percent: number = wantedZoom(win)): void {
	if (win.isDestroyed()) {
		return;
	}
	const factor = uiZoomToFactor(percent);
	if (win.webContents.getZoomFactor() === factor) {
		return;
	}
	win.webContents.setZoomFactor(factor);
}

function isZoomIdle(win: BrowserWindow): boolean {
	return win.isDestroyed() || win.isMinimized() || !win.isVisible() || !win.isFocused();
}

function restoreUiZoom(win: BrowserWindow): void {
	if (win.isDestroyed() || win.webContents.getZoomFactor() === uiZoomToFactor(wantedZoom(win))) {
		return;
	}
	// setZoomFactor inside the focus event aborts Windows Alt-Tab activation.
	setImmediate(() => applyUiZoom(win));
}

function isZoomShortcut(input: Input): boolean {
	if (!(input.control || input.meta) || input.alt) {
		return false;
	}
	return ZOOM_KEYS.has(input.key);
}

let settingsWatchStarted = false;

export function startWindowZoomSync(forEach: (fn: (win: BrowserWindow) => void) => void): void {
	if (settingsWatchStarted) {
		return;
	}
	settingsWatchStarted = true;
	subscribeSettings((settings) => {
		forEach((win) => {
			// saving the previewed value ends the preview; any other save (a torrent menu, a sync) keeps it
			if (previewZoom.get(win) === settings.uiZoom) {
				previewZoom.delete(win);
			}
			applyUiZoom(win, previewZoom.get(win) ?? settings.uiZoom);
		});
	});
}

export function attachWindowZoom(win: BrowserWindow): void {
	void win.webContents.setVisualZoomLevelLimits(1, 1);
	applyUiZoom(win);

	win.webContents.on("before-input-event", (event, input) => {
		if (input.type !== "keyDown" && input.type !== "keyUp") {
			return;
		}
		if (isZoomShortcut(input)) {
			event.preventDefault();
		}
	});

	win.webContents.on("did-finish-load", () => {
		applyUiZoom(win);
	});
	win.webContents.on("zoom-changed", () => {
		if (isZoomIdle(win)) {
			return;
		}
		applyUiZoom(win);
	});
	win.on("focus", () => restoreUiZoom(win));
	win.on("restore", () => restoreUiZoom(win));
	win.on("show", () => restoreUiZoom(win));

	const onDisplayMetricsChanged = (_event: Event, _display: Display, changedMetrics: string[]): void => {
		if (isZoomIdle(win) || !changedMetrics.some((metric) => DPI_METRICS.has(metric))) {
			return;
		}
		applyUiZoom(win);
		clampWindowToWorkArea(win);
	};
	const onDisplayRemoved = (): void => {
		if (isZoomIdle(win)) {
			return;
		}
		applyUiZoom(win);
		clampWindowToWorkArea(win);
	};

	screen.on("display-metrics-changed", onDisplayMetricsChanged);
	screen.on("display-removed", onDisplayRemoved);
	win.on("closed", () => {
		screen.off("display-metrics-changed", onDisplayMetricsChanged);
		screen.off("display-removed", onDisplayRemoved);
	});
}

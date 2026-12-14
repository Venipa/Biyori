import type { BrowserWindow, Input } from "electron";

type FullscreenKeyEvent = Pick<Input, "type" | "key" | "control" | "alt" | "shift" | "meta">;

/**
 * F11 on Windows and Linux. macOS has no F11, so it keeps the system full screen shortcut (Ctrl+Cmd+F).
 * Exactly these modifiers: a chord like Ctrl+F11 or Cmd+F11 belongs to something else.
 */
export function isFullscreenShortcut(input: FullscreenKeyEvent, mac = process.platform === "darwin"): boolean {
	if (input.type !== "keyDown") {
		return false;
	}
	if (mac) {
		return input.key.toLowerCase() === "f" && input.control && input.meta && !input.alt && !input.shift;
	}
	return input.key === "F11" && !input.control && !input.meta && !input.alt && !input.shift;
}

/** Full screen for a window with a renderer-drawn title bar, which has no menu accelerator of its own. */
export function attachFullscreenShortcut(win: BrowserWindow): void {
	win.webContents.on("before-input-event", (event, input) => {
		if (!isFullscreenShortcut(input)) {
			return;
		}
		event.preventDefault();
		win.setFullScreen(!win.isFullScreen());
	});
}

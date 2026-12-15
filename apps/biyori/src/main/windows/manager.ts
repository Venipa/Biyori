import { join } from "node:path";
import { logger } from "@biyori/logger";
import { is, platform } from "@electron-toolkit/utils";
import { app, BrowserWindow, type BrowserWindowConstructorOptions, nativeTheme, screen, shell } from "electron";
import iconWin from "../../../resources/icon.ico?asset";
import icon from "../../../resources/logo.png?asset";
import { isHttpUrl } from "../../lib/http-url";
import { attachTrpcWindow } from "../trpc-handler";
import { attachFullscreenShortcut } from "./fullscreen";
import { attachRendererNavigationGuard } from "./navigation";
import { attachWindowState } from "./state";
import { fitWindowSize } from "./work-area";
import { attachWindowZoom, startWindowZoomSync } from "./zoom";

export type WindowDefinition = {
	title: string;
	width: number;
	height: number;
	minWidth?: number;
	minHeight?: number;
	maxWidth?: number;
	maxHeight?: number;
	to?: string;
	singleton?: boolean;
	saveState?: boolean;
	alwaysOnTop?: boolean;
	resizable?: boolean;
	/** macOS: hide the traffic lights (the splash has no title bar) */
	hideWindowButtons?: boolean;
};

export type OpenWindowOptions = {
	show?: boolean;
	skipTaskbar?: boolean;
	to?: string;
};

type WindowEntry = {
	id: string;
	win: BrowserWindow;
};

export function loadAppUrl(win: BrowserWindow, to?: string): void {
	const hash = to ? (to.startsWith("/") ? to : `/${to}`) : "";
	const rendererUrl = process.env.ELECTRON_RENDERER_URL;
	if (is.dev && rendererUrl) {
		const url = new URL(rendererUrl);
		if (hash) {
			url.hash = hash;
		}
		void win.loadURL(url.toString());
		return;
	}

	void win.loadFile(join(__dirname, "../renderer/index.html"), hash ? { hash } : {});
}

function windowBackgroundColor(): string {
	return nativeTheme.shouldUseDarkColors ? "#252525" : "#ffffff";
}

function centerOnParent(win: BrowserWindow, parent: BrowserWindow): void {
	if (win.isDestroyed() || parent.isDestroyed()) {
		return;
	}
	const parentBounds = parent.getBounds();
	const { width, height } = win.getBounds();
	win.setPosition(Math.round(parentBounds.x + (parentBounds.width - width) / 2), Math.round(parentBounds.y + (parentBounds.height - height) / 2));
}

export function stealWindowFocus(win: BrowserWindow): void {
	if (win.isDestroyed()) {
		return;
	}
	if (win.isMinimized()) {
		win.restore();
	}
	win.moveTop();
	win.focus();
	if (process.platform === "darwin") {
		app.focus({ steal: true });
	}
}

export class WindowManager<TId extends string> {
	private readonly windows = new Map<TId, WindowEntry>();

	constructor(private readonly definitions: Record<TId, WindowDefinition>) {
		startWindowZoomSync((fn) => this.forEachWindow(fn));
	}

	forEachWindow(fn: (win: BrowserWindow) => void): void {
		for (const entry of this.windows.values()) {
			if (!entry.win.isDestroyed()) {
				fn(entry.win);
			}
		}
	}

	get(id: TId): BrowserWindow | null {
		const entry = this.windows.get(id);
		if (!entry || entry.win.isDestroyed()) {
			this.windows.delete(id);
			return null;
		}
		return entry.win;
	}

	open(id: TId, options: OpenWindowOptions = {}): BrowserWindow {
		const definition = this.definitions[id];
		const singleton = definition.singleton !== false;
		const existing = this.get(id);
		if (singleton && existing) {
			existing.show();
			existing.focus();
			return existing;
		}

		const show = options.show ?? true;
		const parent = id === "main" ? undefined : (this.get("main" as TId) ?? undefined);
		const isMac = process.platform === "darwin";
		const skipTaskbar = options.skipTaskbar ?? Boolean(parent && !isMac);
		// fit the requested size to the display, so a small or scaled screen still gets a window it can maximize
		const size = fitWindowSize(
			{ width: definition.width, height: definition.height, minWidth: definition.minWidth, minHeight: definition.minHeight },
			screen.getPrimaryDisplay().workArea,
		);
		const win = this.createChrome({
			title: definition.title,
			width: size.width,
			height: size.height,
			minWidth: size.minWidth,
			minHeight: size.minHeight,
			maxWidth: definition.maxWidth,
			maxHeight: definition.maxHeight,
			show,
			skipTaskbar,
			alwaysOnTop: definition.alwaysOnTop ?? false,
			modal: false,
			parent,
			resizable: definition.resizable,
		});
		if (isMac && definition.hideWindowButtons) {
			win.setWindowButtonVisibility(false);
		}

		this.windows.set(id, { id, win });
		win.on("closed", () => {
			if (this.windows.get(id)?.win === win) {
				this.windows.delete(id);
			}
			if (parent && !parent.isDestroyed()) {
				stealWindowFocus(parent);
			}
		});

		if (definition.saveState) {
			attachWindowState(win, String(id), {
				width: definition.width,
				height: definition.height,
			});
		} else if (parent) {
			centerOnParent(win, parent);
		}

		loadAppUrl(win, options.to ?? definition.to);
		return win;
	}

	close(id: TId): void {
		const win = this.get(id);
		if (!win) {
			return;
		}
		this.dismiss(win);
	}

	/** Child/modal windows must be destroyed. hide()+close() leaves the parent sheet-locked on macOS. */
	dismiss(win: BrowserWindow): void {
		if (win.isDestroyed()) {
			return;
		}
		if (win.getParentWindow()) {
			win.destroy();
			return;
		}
		win.hide();
		win.close();
	}

	destroyAll(): void {
		const wins = [...this.windows.values()].map((entry) => entry.win);
		this.windows.clear();
		for (const win of wins) {
			if (!win.isDestroyed()) {
				win.destroy();
			}
		}
	}

	private createChrome(options: {
		title: string;
		width: number;
		height: number;
		minWidth?: number;
		minHeight?: number;
		maxWidth?: number;
		maxHeight?: number;
		show: boolean;
		skipTaskbar: boolean;
		alwaysOnTop: boolean;
		modal: boolean;
		parent?: BrowserWindow;
		resizable?: boolean;
	}): BrowserWindow {
		const ctor: BrowserWindowConstructorOptions = {
			title: options.title,
			width: options.width,
			height: options.height,
			minWidth: options.minWidth,
			minHeight: options.minHeight,
			maxWidth: options.maxWidth,
			maxHeight: options.maxHeight,
			show: false,
			skipTaskbar: platform.isMacOS ? false : options.skipTaskbar,
			alwaysOnTop: options.alwaysOnTop,
			modal: options.modal,
			parent: options.parent,
			center: !options.parent,
			// macOS keeps its native traffic lights, centred in the renderer's 32 px title bar; elsewhere the renderer draws the buttons
			...(platform.isMacOS ? { titleBarStyle: "hidden", trafficLightPosition: { x: 12, y: 10 } } : { frame: false }),
			fullscreenable: !options.parent,
			// child windows (update) can't go full screen, so their green button must not zoom either
			...(platform.isMacOS && options.parent ? { maximizable: false } : {}),
			backgroundColor: windowBackgroundColor(),
			autoHideMenuBar: true,
			acceptFirstMouse: platform.isMacOS,
			...(platform.isLinux ? { icon } : {}),
			...(platform.isWindows ? { icon: iconWin } : {}),
			...(options.resizable === false ? { resizable: false } : {}),
			webPreferences: {
				preload: join(__dirname, "../preload/index.js"),
				sandbox: false,
				contextIsolation: true,
			},
		};

		const win = new BrowserWindow(ctor);
		attachFullscreenShortcut(win);

		win.on("ready-to-show", () => {
			if (!options.show) {
				return;
			}
			win.show();
		});

		win.webContents.setWindowOpenHandler((details) => {
			if (!isHttpUrl(details.url)) {
				return { action: "deny" };
			}
			void shell
				.openExternal(details.url)
				.catch((error: unknown) => logger.warn("openExternal failed", error))
				.finally(() => {
					if (!win.isDestroyed()) {
						win.setEnabled(true);
					}
				});
			return { action: "deny" };
		});
		attachRendererNavigationGuard(win);

		attachTrpcWindow(win);
		attachWindowZoom(win);
		return win;
	}
}

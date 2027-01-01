import { readFile, realpath, stat, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { logger } from "@biyori/logger";
import { VIDEO_EXT } from "@biyori/recognition";
import { observable } from "@trpc/server/observable";
import { app, dialog, Menu, shell } from "electron";
import { z } from "zod";
import { isHttpUrl } from "../../lib/http-url";
import { appMenuSchema } from "../../lib/schemas/app-menu";
import { onAppMenuAction, setAppMenu } from "../app-menu";
import type { DatabaseClient } from "../db";
import { anime } from "../db/schema";
import { requestAppRelaunch, requestQuit } from "../handlers/quit-handler";
import { setTrayState } from "../handlers/tray-state";
import { runFileDialog } from "../lib/file";
import { isPathInsideAny } from "../lib/open-guard";
import { decryptPublicData, encryptPublicData } from "../lib/store/createYmlStore";
import { linuxDisplayState } from "../linux-display";
import { onOpenSettings } from "../open-settings";
import { onScrollGesture } from "../scroll-gesture";
import { loadAppSettings } from "../settings";
import type { ScrollGestureEvent } from "../track/hana-client";
import { t } from "../trpc";
import { onAskUnsaved, setUnsaved, unsavedAnswered } from "../unsaved";
import { downloadAppUpdate, getUpdateState } from "../updater";
import { windowManager } from "../windows";
import { setZoomPreview } from "../windows/zoom";

const BIYORI_FILE_FILTERS = [{ name: "Biyori", extensions: ["biyori"] }];

/** Paths from the renderer may only reach the shell inside a library or series folder. */
async function requireLibraryPath(db: DatabaseClient, path: string): Promise<void> {
	const folders = await db.select({ folder: anime.folder }).from(anime);
	const roots = [...loadAppSettings().libraryFolders.map((entry) => entry.path), ...folders.map((row) => row.folder)];
	if (!isPathInsideAny(path, roots)) {
		throw new Error("Path is outside the library");
	}
}

function requireWindow(getBrowserWindow: () => Electron.BrowserWindow | null) {
	const win = getBrowserWindow();
	if (!win || win.isDestroyed()) {
		throw new Error("No browser window");
	}
	return win;
}

function asPlainRecord(value: unknown): Record<string, unknown> {
	const plain: unknown = JSON.parse(JSON.stringify(value));
	if (!plain || typeof plain !== "object" || Array.isArray(plain)) {
		throw new Error("Invalid export payload");
	}
	return plain as Record<string, unknown>;
}

type WindowChromeState = {
	maximized: boolean;
	/** macOS hides the traffic lights in full screen, so the title bar drops their gap */
	fullscreen: boolean;
	focused: boolean;
	minimizable: boolean;
	maximizable: boolean;
	closable: boolean;
};

function readWindowChrome(win: Electron.BrowserWindow | null): WindowChromeState {
	if (!win || win.isDestroyed()) {
		return { maximized: false, fullscreen: false, focused: false, minimizable: false, maximizable: false, closable: false };
	}
	return {
		maximized: win.isMaximized() || win.isFullScreen(),
		fullscreen: win.isFullScreen(),
		focused: win.isFocused(),
		minimizable: win.isMinimizable(),
		maximizable: win.isMaximizable(),
		closable: win.isClosable(),
	};
}

export const desktopRouter = t.router({
	linuxDisplay: t.procedure.query(() => linuxDisplayState()),
	restartApp: t.procedure.mutation(() => {
		void requestAppRelaunch();
		return { ok: true as const };
	}),
	openUpdate: t.procedure.mutation(() => {
		windowManager.open("update");
		const status = getUpdateState();
		if (status.updateAvailable && !status.updateReady) {
			void downloadAppUpdate();
		}
		return { ok: true as const };
	}),
	closeUpdate: t.procedure.mutation(() => {
		windowManager.close("update");
		return { ok: true as const };
	}),
	onWindowState: t.procedure.subscription(({ ctx }) => {
		return observable<WindowChromeState>((emit) => {
			const win = ctx.getBrowserWindow();
			const push = (): void => {
				emit.next(readWindowChrome(win));
			};
			push();
			if (!win || win.isDestroyed()) {
				return () => undefined;
			}
			win.on("maximize", push);
			win.on("unmaximize", push);
			win.on("enter-full-screen", push);
			win.on("leave-full-screen", push);
			win.on("focus", push);
			win.on("blur", push);
			return () => {
				if (win.isDestroyed()) {
					return;
				}
				win.off("maximize", push);
				win.off("unmaximize", push);
				win.off("enter-full-screen", push);
				win.off("leave-full-screen", push);
				win.off("focus", push);
				win.off("blur", push);
			};
		});
	}),
	/** macOS: the renderer's menus, shown in the system menu bar; null puts back the system menus only */
	setAppMenu: t.procedure.input(appMenuSchema.nullable()).mutation(({ input }) => {
		if (process.platform === "darwin") {
			setAppMenu(input);
		}
		return { ok: true as const };
	}),
	onAppMenuAction: t.procedure.subscription(() => observable<string>((emit) => onAppMenuAction((id) => emit.next(id)))),
	onOpenSettings: t.procedure.subscription(() => observable<true>((emit) => onOpenSettings(() => emit.next(true)))),
	setUnsaved: t.procedure.input(z.boolean()).mutation(({ input }) => setUnsaved(input)),
	onAskUnsaved: t.procedure.subscription(() => observable<true>((emit) => onAskUnsaved(() => emit.next(true)))),
	unsavedAnswered: t.procedure.mutation(() => unsavedAnswered()),
	onScrollGesture: t.procedure.subscription(() => observable<ScrollGestureEvent>((emit) => onScrollGesture((event) => emit.next(event)))),
	/** macOS: a swipe of three fingers, and what mouse software (Logi Options+) sends for the side buttons. Real button presses reach the renderer. */
	onSwipe: t.procedure.subscription(({ ctx }) =>
		observable<"back" | "forward">((emit) => {
			const win = requireWindow(ctx.getBrowserWindow);
			const onSwipe = (_event: Electron.Event, direction: string) => {
				if (direction === "left" || direction === "right") {
					emit.next(direction === "left" ? "back" : "forward");
				}
			};
			win.on("swipe", onSwipe);
			return () => win.off("swipe", onSwipe);
		}),
	),
	minimizeWindow: t.procedure.mutation(({ ctx }) => {
		requireWindow(ctx.getBrowserWindow).minimize();
		return { ok: true as const };
	}),
	toggleMaximizeWindow: t.procedure.mutation(({ ctx }) => {
		const win = requireWindow(ctx.getBrowserWindow);
		if (win.isMaximized()) {
			win.unmaximize();
		} else {
			win.maximize();
		}
		return { maximized: win.isMaximized() };
	}),
	toggleFullScreen: t.procedure.mutation(({ ctx }) => {
		const win = requireWindow(ctx.getBrowserWindow);
		win.setFullScreen(!win.isFullScreen());
		return { fullscreen: !win.isFullScreen() };
	}),
	closeWindow: t.procedure.mutation(({ ctx }) => {
		const win = requireWindow(ctx.getBrowserWindow);
		if (win === windowManager.get("main")) {
			// its close handler hides to the tray or quits, and asks about unsaved edits before it hides anything
			win.close();
		} else if (win.isClosable()) {
			windowManager.dismiss(win);
		}
		return { ok: true as const };
	}),
	quit: t.procedure.input(z.object({ force: z.boolean().optional() }).optional()).mutation(async ({ input }) => {
		await requestQuit(!!input?.force);
		return { ok: true as const };
	}),
	restore: t.procedure.mutation(() => {
		setTrayState("visible");
		return { ok: true as const };
	}),
	windowState: t.procedure.query(({ ctx }) => {
		const win = ctx.getBrowserWindow();
		return { maximized: win?.isMaximized() ?? false };
	}),
	openPath: t.procedure.input(z.object({ path: z.string().min(1) })).mutation(async ({ ctx, input }) => {
		await requireLibraryPath(ctx.db, input.path);
		// realpath: a link or junction in the library must not open a program elsewhere
		const target = await realpath(input.path);
		if (!(await stat(target)).isDirectory() && !VIDEO_EXT.test(extname(target).slice(1))) {
			throw new Error("Only folders and video files can be opened");
		}
		const win = ctx.getBrowserWindow();
		void shell.openPath(input.path).finally(() => {
			if (win && !win.isDestroyed()) {
				win.setEnabled(true);
			}
		});
		return { ok: true as const };
	}),
	/** Opens the system's file manager with the file selected. */
	showInFolder: t.procedure.input(z.object({ path: z.string().min(1) })).mutation(async ({ ctx, input }) => {
		await requireLibraryPath(ctx.db, input.path);
		shell.showItemInFolder(normalize(input.path));
		return { ok: true as const };
	}),
	previewZoom: t.procedure.input(z.object({ percent: z.number().int().min(75).max(150).nullable() })).mutation(({ ctx, input }) => {
		const win = ctx.getBrowserWindow();
		if (win) {
			setZoomPreview(win, input.percent);
		}
		return { ok: true as const };
	}),
	openExternal: t.procedure.input(z.object({ url: z.string().min(1) })).mutation(({ ctx, input }) => {
		if (!isHttpUrl(input.url)) {
			throw new Error("Only http(s) links can be opened");
		}
		const win = ctx.getBrowserWindow();
		void shell
			.openExternal(input.url)
			.catch((error: unknown) => logger.warn("openExternal failed", error))
			.finally(() => {
				if (win && !win.isDestroyed()) {
					win.setEnabled(true);
				}
			});
		return { ok: true as const };
	}),
	pickFolder: t.procedure.mutation(async ({ ctx }) => {
		const result = await runFileDialog(ctx.getBrowserWindow(), () =>
			dialog.showOpenDialog({
				defaultPath: app.getPath("home"),
				properties: ["openDirectory"],
			}),
		);
		const path = result.canceled ? null : (result.filePaths[0] ?? null);
		return { path };
	}),
	pickFile: t.procedure.mutation(async ({ ctx }) => {
		const result = await runFileDialog(ctx.getBrowserWindow(), () =>
			dialog.showOpenDialog({
				defaultPath: app.getPath("home"),
				properties: ["openFile"],
			}),
		);
		const path = result.canceled ? null : (result.filePaths[0] ?? null);
		return { path };
	}),
	exportBiyori: t.procedure
		.input(
			z.object({
				defaultName: z.string().min(1),
				payload: z.unknown(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const win = ctx.getBrowserWindow();
			const result = await runFileDialog(win, () =>
				dialog.showSaveDialog({
					defaultPath: join(app.getPath("documents"), input.defaultName),
					filters: BIYORI_FILE_FILTERS,
				}),
			);
			if (result.canceled || !result.filePath) {
				return { ok: false as const, canceled: true as const };
			}
			await writeFile(result.filePath, encryptPublicData(asPlainRecord(input.payload)), "utf8");
			return { ok: true as const, canceled: false as const };
		}),
	importBiyori: t.procedure.mutation(async ({ ctx }) => {
		const win = ctx.getBrowserWindow();
		const result = await runFileDialog(win, () =>
			dialog.showOpenDialog({
				defaultPath: app.getPath("documents"),
				filters: BIYORI_FILE_FILTERS,
				properties: ["openFile"],
			}),
		);
		const path = result.canceled ? null : (result.filePaths[0] ?? null);
		if (!path) {
			return { ok: false as const, canceled: true as const, payload: null };
		}
		try {
			const raw = await readFile(path, "utf8");
			const payload = decryptPublicData(raw);
			return { ok: true as const, canceled: false as const, payload };
		} catch {
			return {
				ok: false as const,
				canceled: false as const,
				payload: null,
			};
		}
	}),
	showDefaultContextMenu: t.procedure.mutation(() => {
		Menu.buildFromTemplate([{ role: "cut" }, { role: "copy" }, { role: "paste" }, { type: "separator" }, { role: "selectAll" }]).popup();
		return { ok: true as const };
	}),
});

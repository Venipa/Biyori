import { ipcLink } from "@biyori/electron-trpc/renderer";
import { createTRPCClient } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../../shared/app-router";

export const ipcTrpc = createTRPCClient<AppRouter>({
	links: [ipcLink({ transformer: superjson })],
});

export const desktopRpc = {
	request: {
		openUpdate: (_input?: Record<string, never>) => ipcTrpc.desktop.openUpdate.mutate(),
		closeUpdate: (_input?: Record<string, never>) => ipcTrpc.desktop.closeUpdate.mutate(),
		minimizeWindow: (_input?: Record<string, never>) => ipcTrpc.desktop.minimizeWindow.mutate(),
		toggleMaximizeWindow: (_input?: Record<string, never>) => ipcTrpc.desktop.toggleMaximizeWindow.mutate(),
		closeWindow: (_input?: Record<string, never>) => ipcTrpc.desktop.closeWindow.mutate(),
		quit: (input?: { force?: boolean }) => ipcTrpc.desktop.quit.mutate(input),
		windowState: (_input?: Record<string, never>) => ipcTrpc.desktop.windowState.query(),
		openPath: (input: { path: string }) => ipcTrpc.desktop.openPath.mutate(input),
		showInFolder: (input: { path: string }) => ipcTrpc.desktop.showInFolder.mutate(input),
		openExternal: (input: { url: string }) => ipcTrpc.desktop.openExternal.mutate(input),
		previewZoom: (input: { percent: number | null }) => ipcTrpc.desktop.previewZoom.mutate(input),
		pickFolder: (_input?: Record<string, never>) => ipcTrpc.desktop.pickFolder.mutate(),
		pickFile: (_input?: Record<string, never>) => ipcTrpc.desktop.pickFile.mutate(),
		exportBiyori: (input: { defaultName: string; payload: Record<string, unknown> }) => ipcTrpc.desktop.exportBiyori.mutate(input),
		importBiyori: (_input?: Record<string, never>) => ipcTrpc.desktop.importBiyori.mutate(),
		showDefaultContextMenu: (_input?: Record<string, never>) => ipcTrpc.desktop.showDefaultContextMenu.mutate(),
	},
};

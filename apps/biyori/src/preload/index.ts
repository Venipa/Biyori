import { exposeElectronTRPC } from "@biyori/electron-trpc/preload";
import { electronAPI } from "@electron-toolkit/preload";
import * as Sentry from "@sentry/electron/renderer";
import { contextBridge } from "electron";
import { scrubSentryEvent } from "../shared/sentry-scrub";

Sentry.init({ beforeSend: scrubSentryEvent, beforeBreadcrumb: scrubSentryEvent });

exposeElectronTRPC();

if (process.contextIsolated) {
	try {
		contextBridge.exposeInMainWorld("electron", electronAPI);
	} catch (error) {
		console.error(error);
	}
} else {
	(
		globalThis as typeof globalThis & {
			electron: typeof electronAPI;
		}
	).electron = electronAPI;
}

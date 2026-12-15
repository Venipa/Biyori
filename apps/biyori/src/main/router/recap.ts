import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app, ClipboardItem, clipboard, dialog } from "electron";
import { z } from "zod";
import { activeService } from "../lib/app-paths";
import { runFileDialog } from "../lib/file";
import { loadRecap } from "../recap";
import { recapCardInput, recapFileName, recapFileType } from "../recap-core";
import { renderRecapCard } from "../recap-export";
import { accountKey, credentialsStore } from "../stores";
import { historyAccount } from "../track/history-account";
import { t } from "../trpc";

/** name, avatar and banner as last synced; empty strings when signed out or not set */
function activeProfile() {
	const active = credentialsStore.get("activeAccount");
	const token = active ? credentialsStore.get("tokens")?.[accountKey(active)] : undefined;
	return { username: token?.username ?? "", avatarUrl: token?.avatarUrl ?? "", bannerUrl: token?.bannerUrl ?? "" };
}
let pickedFolder: string | null = null;

export const recapRouter = t.router({
	get: t.procedure.input(z.object({ year: z.number().int().optional() }).optional()).query(({ ctx, input }) => ({
		...loadRecap(ctx.db, historyAccount(), input?.year),
		service: activeService(),
		profile: activeProfile(),
	})),
	copy: t.procedure.input(recapCardInput).mutation(async ({ input }) => {
		// always PNG: few apps can paste WebP
		const image = await renderRecapCard(input, "png");
		await clipboard.write([new ClipboardItem({ "image/png": new Blob([new Uint8Array(image)], { type: "image/png" }) })]);
	}),
	save: t.procedure.input(recapCardInput).mutation(async ({ ctx, input }) => {
		const type = recapFileType(input);
		const result = await runFileDialog(ctx.getBrowserWindow(), () =>
			dialog.showSaveDialog({ defaultPath: join(app.getPath("pictures"), recapFileName(input)), filters: [{ name: type === "webp" ? "WebP" : "PNG", extensions: [type] }] }),
		);
		if (result.canceled || !result.filePath) {
			return { saved: 0 };
		}
		await writeFile(result.filePath, await renderRecapCard(input, recapFileType(input, result.filePath)));
		return { saved: 1 };
	}),
	/** Save all, step 1: the folder; the renderer then saves card by card (saveToFolder) to show progress */
	pickFolder: t.procedure.mutation(async ({ ctx }) => {
		const result = await runFileDialog(ctx.getBrowserWindow(), () =>
			dialog.showOpenDialog({ defaultPath: app.getPath("pictures"), properties: ["openDirectory", "createDirectory"] }),
		);
		// only a folder the user picked here is ever written to
		const folder = result.canceled ? undefined : result.filePaths[0];
		// cancelled: a run still writing its last card keeps its folder
		pickedFolder = folder ?? pickedFolder;
		return { ok: folder !== undefined };
	}),
	saveToFolder: t.procedure.input(recapCardInput).mutation(async ({ input }) => {
		if (!pickedFolder) {
			throw new Error("No folder picked");
		}
		await writeFile(join(pickedFolder, recapFileName(input)), await renderRecapCard(input, recapFileType(input)));
	}),
});

import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app, ClipboardItem, clipboard, dialog } from "electron";
import { z } from "zod";
import { activeService } from "../lib/app-paths";
import { runFileDialog } from "../lib/file";
import { loadRecap } from "../recap";
import { RECAP_FORMATS, RECAP_KINDS } from "../recap-core";
import { renderRecapCards } from "../recap-export";
import { historyAccount } from "../track/history-account";
import { t } from "../trpc";

const format = z.enum(RECAP_FORMATS).default("story");
const cardInput = z.object({ year: z.number().int(), kind: z.enum(RECAP_KINDS), format });
let pickedFolder: string | null = null;
const fileName = (year: number, kind: string, shape: string) => `biyori-recap-${year}-${kind}-${shape}.png`;

export const recapRouter = t.router({
	get: t.procedure.input(z.object({ year: z.number().int().optional() }).optional()).query(({ ctx, input }) => ({
		...loadRecap(ctx.db, historyAccount(), input?.year),
		service: activeService(),
	})),
	copy: t.procedure.input(cardInput).mutation(async ({ input }) => {
		const [image] = await renderRecapCards(input.year, [input.kind], input.format);
		if (image) {
			await clipboard.write([new ClipboardItem({ "image/png": new Blob([new Uint8Array(image.toPNG())], { type: "image/png" }) })]);
		}
		return { ok: Boolean(image) };
	}),
	save: t.procedure.input(cardInput).mutation(async ({ ctx, input }) => {
		const result = await runFileDialog(ctx.getBrowserWindow(), () =>
			dialog.showSaveDialog({ defaultPath: join(app.getPath("pictures"), fileName(input.year, input.kind, input.format)), filters: [{ name: "PNG", extensions: ["png"] }] }),
		);
		if (result.canceled || !result.filePath) {
			return { saved: 0 };
		}
		const [image] = await renderRecapCards(input.year, [input.kind], input.format);
		if (!image) {
			return { saved: 0 };
		}
		await writeFile(result.filePath, image.toPNG());
		return { saved: 1 };
	}),
	/** Save all, step 1: the folder; the renderer then saves card by card (saveToFolder) to show progress */
	pickFolder: t.procedure.mutation(async ({ ctx }) => {
		const result = await runFileDialog(ctx.getBrowserWindow(), () =>
			dialog.showOpenDialog({ defaultPath: app.getPath("pictures"), properties: ["openDirectory", "createDirectory"] }),
		);
		// only a folder the user picked here is ever written to
		pickedFolder = result.canceled ? null : (result.filePaths[0] ?? null);
		return { ok: pickedFolder !== null };
	}),
	saveToFolder: t.procedure.input(cardInput).mutation(async ({ input }) => {
		if (!pickedFolder) {
			throw new Error("No folder picked");
		}
		const [image] = await renderRecapCards(input.year, [input.kind], input.format);
		if (!image) {
			return { saved: 0 };
		}
		await writeFile(join(pickedFolder, fileName(input.year, input.kind, input.format)), image.toPNG());
		return { saved: 1 };
	}),
});

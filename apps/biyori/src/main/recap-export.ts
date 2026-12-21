import { join } from "node:path";
import { BrowserWindow } from "electron";
import type { RecapCardInput, RecapFormat, RecapKind, RecapQuality } from "./recap-core";
import { attachTrpcWindow } from "./trpc-handler";
import { loadAppUrl } from "./windows/manager";

// CSS px, scaled up whatever the screen's scaling: story 1080 x 1920 or 2160 x 3840, post 1080 x 1350 or 2160 x 2700, board 1920 x 1080 or 3840 x 2160
const CARD_SCALE: Record<RecapQuality, number> = { "1080p": 2, "4k": 4 };
const CARD_SIZE: Record<RecapFormat, { width: number; height: number }> = { story: { width: 540, height: 960 }, post: { width: 540, height: 675 } };
/** the summary is the 16:9 board, whatever the format */
const BOARD_SIZE = { width: 960, height: 540 };
const RENDER_TIMEOUT_MS = 20_000;
// looks the same as the PNG at about a ninth of the size (4K cards: 0.5 MB, not 4 MB)
const WEBP_QUALITY = 90;

function loadCard(win: BrowserWindow, year: number, kind: RecapKind, format: RecapFormat): Promise<void> {
	const ready = `recap-ready:${year}:${kind}:${format}`;
	return new Promise((resolve, reject) => {
		const done = (error?: Error) => {
			clearTimeout(timer);
			win.webContents.off("page-title-updated", onTitle);
			if (error) {
				reject(error);
			} else {
				resolve();
			}
		};
		const onTitle = (_event: Electron.Event, title: string) => {
			if (title === ready) {
				done();
			}
		};
		const timer = setTimeout(() => done(new Error(`recap card ${kind} did not render`)), RENDER_TIMEOUT_MS);
		win.webContents.on("page-title-updated", onTitle);
		loadAppUrl(win, `/recap-card?year=${year}&kind=${kind}&format=${format}`);
	});
}

/** Draws one recap card in a hidden window and returns the image file's bytes. */
export async function renderRecapCard({ year, kind, format, quality }: RecapCardInput, type: "png" | "webp"): Promise<Buffer> {
	const win = new BrowserWindow({
		show: false,
		...(kind === "summary" ? BOARD_SIZE : CARD_SIZE[format]),
		useContentSize: true,
		frame: false,
		webPreferences: {
			preload: join(__dirname, "../preload/index.js"),
			sandbox: false,
			contextIsolation: true,
			offscreen: { deviceScaleFactor: CARD_SCALE[quality] },
		},
	});
	attachTrpcWindow(win);
	try {
		await loadCard(win, year, kind, format);
		if (type === "png") {
			return (await win.webContents.capturePage()).toPNG();
		}
		// NativeImage can't write WebP, Chromium's own screenshot command can
		win.webContents.debugger.attach();
		const { data } = await win.webContents.debugger.sendCommand("Page.captureScreenshot", { format: "webp", quality: WEBP_QUALITY });
		return Buffer.from(data, "base64");
	} finally {
		win.destroy();
	}
}

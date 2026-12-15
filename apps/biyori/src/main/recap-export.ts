import { join } from "node:path";
import { BrowserWindow, type NativeImage } from "electron";
import type { RecapFormat, RecapKind } from "./recap-core";
import { attachTrpcWindow } from "./trpc-handler";
import { loadAppUrl } from "./windows/manager";

// 540 CSS px wide at 2x: story 1080 x 1920, post 1080 x 1350, whatever the screen's scaling
const CARD_WIDTH = 540;
const CARD_HEIGHT: Record<RecapFormat, number> = { story: 960, post: 675 };
const RENDER_TIMEOUT_MS = 20_000;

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

/** Draws recap cards in a hidden window, one after the other. */
export async function renderRecapCards(year: number, kinds: readonly RecapKind[], format: RecapFormat): Promise<NativeImage[]> {
	const win = new BrowserWindow({
		show: false,
		width: CARD_WIDTH,
		height: CARD_HEIGHT[format],
		useContentSize: true,
		frame: false,
		webPreferences: {
			preload: join(__dirname, "../preload/index.js"),
			sandbox: false,
			contextIsolation: true,
			offscreen: { deviceScaleFactor: 2 },
		},
	});
	attachTrpcWindow(win);
	try {
		const images: NativeImage[] = [];
		for (const kind of kinds) {
			await loadCard(win, year, kind, format);
			images.push(await win.webContents.capturePage());
		}
		return images;
	} finally {
		win.destroy();
	}
}

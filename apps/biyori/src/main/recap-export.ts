import { join } from "node:path";
import { BrowserWindow } from "electron";
import { isWideKind, type RecapCardInput, type RecapFormat, type RecapQuality } from "./recap-core";
import { attachTrpcWindow } from "./trpc-handler";
import { loadAppUrl } from "./windows/manager";

// CSS px, scaled up whatever the screen's scaling: story 1080 x 1920 or 2160 x 3840, post 1080 x 1350 or 2160 x 2700, the whole year 1920 x 1080 or 3840 x 2160
const CARD_SCALE: Record<RecapQuality, number> = { "1080p": 2, "4k": 4 };
const CARD_SIZE: Record<RecapFormat, { width: number; height: number }> = { story: { width: 540, height: 960 }, post: { width: 540, height: 675 } };
const WIDE_SIZE = { width: 960, height: 540 };
// art that is not cached yet downloads first, up to 15 s per try
const RENDER_TIMEOUT_MS = 60_000;

function loadCard(win: BrowserWindow, { year, kind, format, quality }: RecapCardInput): Promise<void> {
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
		loadAppUrl(win, `/recap-card?year=${year}&kind=${kind}&format=${format}&scale=${CARD_SCALE[quality]}`);
	});
}

/** Draws one recap card in a hidden window and returns it as a PNG: lossy formats turn the soft gradients into blocks. */
export async function renderRecapCard(card: RecapCardInput): Promise<Buffer> {
	const size = isWideKind(card.kind) ? WIDE_SIZE : CARD_SIZE[card.format];
	const scale = CARD_SCALE[card.quality];
	const win = new BrowserWindow({
		show: false,
		...size,
		useContentSize: true,
		frame: false,
		webPreferences: {
			preload: join(__dirname, "../preload/index.js"),
			sandbox: false,
			contextIsolation: true,
			offscreen: true,
		},
	});
	attachTrpcWindow(win);
	try {
		win.webContents.debugger.attach();
		// Electron crashes when the metrics are set before any page is loaded
		await win.loadURL("about:blank");
		// not offscreen.deviceScaleFactor or the window size: KDE Wayland ignores the first, X11 cuts the second to the screen
		// the page zooms itself: with deviceScaleFactor here, boxes and text snap to whole CSS px, up to 4 px off in the image
		const metrics = { width: size.width * scale, height: size.height * scale, deviceScaleFactor: 1, mobile: false };
		await win.webContents.debugger.sendCommand("Emulation.setDeviceMetricsOverride", metrics);
		await loadCard(win, card);
		// not capturePage: it returns the last drawn frame, which can be from before the art and font were in
		const { data } = await win.webContents.debugger.sendCommand("Page.captureScreenshot", { format: "png" });
		return Buffer.from(data, "base64");
	} finally {
		win.destroy();
	}
}

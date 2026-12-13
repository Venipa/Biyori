import { t } from "@biyori/translations/i18n";
import { WindowManager } from "./windows/manager";

export const windowManager = new WindowManager({
	main: {
		title: t("shell.biyori"),
		width: 1200,
		height: 960,
		minWidth: 960,
		minHeight: 800,
		saveState: true,
	},
	update: {
		title: t("main.window.update"),
		width: 520,
		height: 560,
		minWidth: 420,
		minHeight: 420,
		to: "/update",
		singleton: true,
	},
	splash: {
		title: t("shell.biyori"),
		width: 380,
		height: 240,
		minWidth: 380,
		minHeight: 240,
		maxWidth: 380,
		maxHeight: 240,
		to: "/splash",
		singleton: true,
		resizable: false,
		alwaysOnTop: true,
		hideWindowButtons: true,
	},
});

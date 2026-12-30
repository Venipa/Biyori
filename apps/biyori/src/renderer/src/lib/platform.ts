export const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
export const isWindows = typeof navigator !== "undefined" && /^win/i.test(navigator.platform);
export const SHOW_IN_FOLDER_KEY = isMac ? "anime.showInFinder" : isWindows ? "anime.showInExplorer" : "anime.showInFileManager";

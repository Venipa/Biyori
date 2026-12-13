import { isMac } from "./platform";

/** Every keyboard shortcut, defined once: labels format these and key handlers match them. Mod is ⌘ on macOS, Ctrl elsewhere. */
export const SHORTCUTS = {
	search: "Mod+F",
	searchAll: "Mod+Enter",
	save: "Mod+S",
	saveNote: "Mod+Enter",
	openFolder: "Mod+O",
	playNext: "Mod+N",
	playRandom: "Mod+R",
	back: "Alt+Left",
	forward: "Alt+Right",
} as const;

const THIN_SPACE = String.fromCodePoint(0x2009);
const MAC_KEYS: Record<string, string> = { Mod: "⌘", Alt: "⌥", Shift: "⇧", Ctrl: "⌃", Enter: "↵", Left: "←", Right: "→" };
const OTHER_KEYS: Record<string, string> = { Mod: "Ctrl", Enter: "↵" };
const EVENT_KEYS: Record<string, string> = { Enter: "enter", Left: "arrowleft", Right: "arrowright" };

/** "Mod+N" -> "⌘ N" on macOS (thin space between keys), "Ctrl+N" elsewhere. */
export function formatShortcut(keys: string, mac = isMac): string {
	const parts = keys.split("+");
	return mac ? parts.map((part) => MAC_KEYS[part] ?? part).join(THIN_SPACE) : parts.map((part) => OTHER_KEYS[part] ?? part).join("+");
}

type KeyEventLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean };

/** True when the event is exactly this shortcut: its key and its modifiers, no extra ones. */
export function matchesShortcut(event: KeyEventLike, keys: string, mac = isMac): boolean {
	const parts = keys.split("+");
	const key = parts[parts.length - 1] ?? "";
	const mods = new Set(parts.slice(0, -1));
	const mod = mods.has("Mod");
	return (
		event.metaKey === (mac && mod) &&
		event.ctrlKey === ((!mac && mod) || mods.has("Ctrl")) &&
		event.altKey === mods.has("Alt") &&
		event.shiftKey === mods.has("Shift") &&
		event.key.toLowerCase() === (EVENT_KEYS[key] ?? key.toLowerCase())
	);
}

import { Menu } from "electron";
import type { AppMenu } from "../lib/schemas/app-menu";
import { appMenuTemplate } from "./app-menu-template";

type ActionListener = (id: string) => void;
const listeners = new Set<ActionListener>();

export function onAppMenuAction(listener: ActionListener): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function emit(id: string): void {
	for (const listener of listeners) {
		listener(id);
	}
}

/** Null: system menus only. */
export function setAppMenu(menus: AppMenu | null): void {
	Menu.setApplicationMenu(Menu.buildFromTemplate(appMenuTemplate(menus, emit)));
}

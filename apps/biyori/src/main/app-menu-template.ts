import type { MenuItemConstructorOptions } from "electron";
import type { AppMenu, AppMenuNode } from "../lib/schemas/app-menu";

function toItem(node: AppMenuNode, onClick: (id: string) => void): MenuItemConstructorOptions {
	switch (node.type) {
		case "separator":
			return { type: "separator" };
		case "item":
			return { label: node.label, enabled: node.enabled, click: () => onClick(node.id) };
		case "checkbox":
			return { type: "checkbox", label: node.label, checked: node.checked, enabled: node.enabled, click: () => onClick(node.id) };
		case "radio":
			return { type: "radio", label: node.label, checked: node.checked, click: () => onClick(node.id) };
		case "submenu":
			return { label: node.label, submenu: node.items.map((child) => toItem(child, onClick)) };
	}
}

/** macOS menu bar: the app's menus around the system app/Edit/Window menus (Edit keeps copy and paste working); the last menu is Help. */
export function appMenuTemplate(menus: AppMenu | null, onClick: (id: string) => void): MenuItemConstructorOptions[] {
	const own = (menus ?? []).map((menu): MenuItemConstructorOptions => ({ label: menu.label, submenu: menu.items.map((node) => toItem(node, onClick)) }));
	const help = own.length > 1 ? own.pop() : undefined;
	const [first, ...rest] = own;
	return [{ role: "appMenu" }, ...(first ? [first] : []), { role: "editMenu" }, ...rest, { role: "windowMenu" }, ...(help ? [{ ...help, role: "help" as const }] : [])];
}

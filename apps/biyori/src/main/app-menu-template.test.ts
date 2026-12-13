import { describe, expect, test } from "bun:test";
import type { AppMenu } from "../lib/schemas/app-menu";
import { appMenuTemplate } from "./app-menu-template";

const menus: AppMenu = ["File", "Services", "View", "Tools", "Help"].map((label) => ({ label, items: [{ type: "item", id: `${label}.x`, label: "x", enabled: true }] }));
const names = (template: ReturnType<typeof appMenuTemplate>) => template.map((item) => item.role ?? item.label);

describe("macOS app menu", () => {
	test("keeps the system menus around the app's, Help last", () => {
		const template = appMenuTemplate(menus, () => {});
		expect(names(template)).toEqual(["appMenu", "File", "editMenu", "Services", "View", "Tools", "windowMenu", "help"]);
		expect(template.at(-1)?.label).toBe("Help");
	});

	test("no app menus still keeps Edit, so copy and paste work", () => {
		expect(names(appMenuTemplate(null, () => {}))).toEqual(["appMenu", "editMenu", "windowMenu"]);
	});

	test("a click reports the item id", () => {
		const clicked: string[] = [];
		const file = appMenuTemplate(menus, (id) => clicked.push(id))[1];
		const submenu = file?.submenu as { click?: () => void }[];
		submenu[0]?.click?.();
		expect(clicked).toEqual(["File.x"]);
	});
});

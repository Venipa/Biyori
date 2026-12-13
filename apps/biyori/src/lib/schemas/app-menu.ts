import { z } from "zod";

/** One menu item as both the in-app Menubar and the macOS menu bar show it; clicks come back by id. */
export type AppMenuNode =
	| { type: "item"; id: string; label: string; enabled: boolean }
	| { type: "checkbox"; id: string; label: string; checked: boolean; enabled: boolean }
	| { type: "radio"; id: string; label: string; checked: boolean }
	| { type: "separator" }
	| { type: "submenu"; label: string; items: AppMenuNode[] };

export type AppMenu = { label: string; items: AppMenuNode[] }[];

const label = z.string().max(500);
const id = z.string().min(1).max(1000);

export const appMenuNodeSchema: z.ZodType<AppMenuNode> = z.lazy(() =>
	z.discriminatedUnion("type", [
		z.object({ type: z.literal("item"), id, label, enabled: z.boolean() }),
		z.object({ type: z.literal("checkbox"), id, label, checked: z.boolean(), enabled: z.boolean() }),
		z.object({ type: z.literal("radio"), id, label, checked: z.boolean() }),
		z.object({ type: z.literal("separator") }),
		z.object({ type: z.literal("submenu"), label, items: z.array(appMenuNodeSchema).max(200) }),
	]),
);

export const appMenuSchema = z.array(z.object({ label, items: z.array(appMenuNodeSchema).max(200) })).max(12);

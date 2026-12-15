"use client";

import { usePathname } from "fumadocs-core/framework";
import type * as PageTree from "fumadocs-core/page-tree";
import { SidebarItem } from "fumadocs-ui/components/sidebar/base";
import { motion, useReducedMotion } from "motion/react";
import { normalizePath } from "@/lib/chapters";

/** Docs sidebar row: one shared red dot (layoutId) springs from the old page to the new one, same spring as the pill. */
export function SidebarPage({ item }: { item: PageTree.Item }) {
	const reduce = useReducedMotion();
	const active = normalizePath(item.url) === normalizePath(usePathname());
	return (
		<SidebarItem
			href={item.url}
			external={item.external}
			active={active}
			// TanStack marks /docs/ current on every docs page (prefix match, and it owns aria-current); make it exact.
			{...({ activeOptions: { exact: true } } as object)}
			className='relative flex items-center rounded-lg py-[5px] ps-7 pe-2 text-fd-muted-foreground transition-colors hover:bg-fd-accent/50 hover:text-fd-foreground focus-visible:outline-offset-[-2px] data-[active=true]:text-fd-foreground'>
			{active ? (
				<motion.span
					layoutId='sidebar-dot'
					transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 32 }}
					aria-hidden
					className='absolute inset-s-3 top-1/2 -mt-[3px] size-1.5 rounded-full bg-shu'
				/>
			) : null}
			{item.name}
		</SidebarItem>
	);
}

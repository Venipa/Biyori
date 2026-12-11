"use client";
import { RootProvider } from "fumadocs-ui/provider/tanstack";
import type { ReactNode } from "react";
import { ChaptersProvider } from "@/components/chapters";
import SearchDialog from "@/components/search";
import type { Chapter } from "@/lib/chapters";

export function Provider({ children, chapters }: { children: ReactNode; chapters: Chapter[] }) {
	// Outside RootProvider: it renders the search dialog next to its children, and the dialog needs the chapters.
	return (
		<ChaptersProvider chapters={chapters}>
			<RootProvider search={{ SearchDialog }} theme={{ defaultTheme: "dark", enableSystem: false }}>
				{children}
			</RootProvider>
		</ChaptersProvider>
	);
}

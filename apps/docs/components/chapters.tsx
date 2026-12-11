"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { Chapter } from "@/lib/chapters";

const ChaptersContext = createContext<Chapter[]>([]);

export function ChaptersProvider({ chapters, children }: { chapters: Chapter[]; children: ReactNode }) {
	return <ChaptersContext value={chapters}>{children}</ChaptersContext>;
}

export const useChapters = () => useContext(ChaptersContext);

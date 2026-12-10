import { type RowData, type TableOptions, useReactTable } from "@tanstack/react-table";

/**
 * react-table's auto resets (page index, expanded) call setState whenever `data` changes identity.
 * A rows array rebuilt on every render then re-renders forever: it froze the search page. No table here paginates or expands.
 */
export const appTableDefaults = { autoResetAll: false } as const;

/** The only way to make a table (biome bans useReactTable elsewhere). */
export function useAppTable<TData extends RowData>(options: TableOptions<TData>) {
	return useReactTable({ ...options, ...appTableDefaults });
}

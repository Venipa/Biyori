import type { ColumnSizingState, OnChangeFn } from "@tanstack/react-table";
import { z } from "zod";
import { useStoredState } from "./use-stored-state";

const STORAGE_PREFIX = "biyori.table-columns.";
export const columnSizingSchema = z.record(z.string(), z.number().finite().min(1).max(4000));

export function usePersistedColumnSizing(tableId: string): {
	columnSizing: ColumnSizingState;
	onColumnSizingChange: OnChangeFn<ColumnSizingState>;
} {
	const [columnSizing, setColumnSizing] = useStoredState(window.localStorage, `${STORAGE_PREFIX}${tableId}`, columnSizingSchema, {});
	return { columnSizing, onColumnSizingChange: setColumnSizing };
}

import { expect, test } from "bun:test";
import { createTable, getCoreRowModel, getSortedRowModel, type TableOptionsResolved } from "@tanstack/react-table";
import { appTableDefaults } from "./app-table";

type Row = { id: number };

/** Feeds a new data array (same rows, new identity) like an unmemoized render does, and counts state writes. */
async function stateWritesOnNewData(extra: Partial<TableOptionsResolved<Row>>): Promise<number> {
	let writes = 0;
	const options = (data: Row[]): TableOptionsResolved<Row> => ({
		data,
		columns: [{ accessorKey: "id" }],
		state: {},
		onStateChange: () => {
			writes += 1;
		},
		renderFallbackValue: null,
		getCoreRowModel: getCoreRowModel(),
		getSortedRowModel: getSortedRowModel(),
		...extra,
	});
	const table = createTable(options([{ id: 1 }]));
	table.getRowModel();
	for (let i = 0; i < 3; i += 1) {
		table.setOptions((prev) => ({ ...prev, ...options([{ id: 1 }]) }));
		table.getRowModel();
		await Promise.resolve();
		await Promise.resolve();
	}
	return writes;
}

test("new data identity does not write table state (no render loop)", async () => {
	expect(await stateWritesOnNewData({})).toBeGreaterThan(0);
	expect(await stateWritesOnNewData(appTableDefaults)).toBe(0);
});

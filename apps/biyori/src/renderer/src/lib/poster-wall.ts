export function posterColumns(width: number, tileWidth: number, gap: number): number {
	return Math.max(1, Math.floor((width + gap) / (tileWidth + gap)));
}

/** Columns from the minimum tile width, then the leftover space is shared out, so a column appears once another minimum tile fits. */
export function stretchedColumns(width: number, minTile: number, gap: number): { columns: number; tileWidth: number } {
	const columns = posterColumns(width, minTile, gap);
	return { columns, tileWidth: Math.max(1, (width - gap * (columns - 1)) / columns) };
}

export function chunk<T>(items: T[], size: number): T[][] {
	const rows: T[][] = [];
	for (let index = 0; index < items.length; index += size) {
		rows.push(items.slice(index, index + size));
	}
	return rows;
}

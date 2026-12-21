/** The recap board's slanted panels, in px of its 1920 x 1080 page. */
export const BOARD_WIDTH = 1920;
export const BOARD_HEIGHT = 1080;
/** half the gutter between two panels */
const GAP = 6;
/** how far a row's first divider leans over its height; the next one leans back */
const SLANTS = [-134, 80, -50];

export type BoardPanel = {
	left: number;
	top: number;
	width: number;
	height: number;
	clipPath: string;
	/** insets from the panel's box that keep text clear of the slanted edges */
	text: { left: number; right: number; bottom: number; width: number };
};

/** Row edges as [height on the left, height on the right]; a missing row leaves its space to the last one. */
function rowEdges(rows: number): Array<[number, number]> {
	return [
		[0, 0],
		...(
			[
				[478, 426],
				[772, 804],
			] as Array<[number, number]>
		).slice(0, rows - 1),
		[BOARD_HEIGHT, BOARD_HEIGHT],
	];
}

/** Panels for rows of relative widths, e.g. [[5, 3], [1, 1, 1]]. */
export function boardLayout(rows: ReadonlyArray<readonly number[]>): BoardPanel[][] {
	const edges = rowEdges(rows.length);
	return rows.map((weights, row) => {
		const total = weights.reduce((sum, weight) => sum + weight, 0);
		const edgeAt = (edge: number, x: number) => edges[edge][0] + ((edges[edge][1] - edges[edge][0]) * x) / BOARD_WIDTH;
		// a divider's x at the top and bottom of the row; the page edges stay straight
		const divider = (index: number): [number, number] => {
			const x = (weights.slice(0, index).reduce((sum, weight) => sum + weight, 0) / total) * BOARD_WIDTH;
			const lean = index === 0 || index === weights.length ? 0 : (SLANTS[row] / 2) * (index % 2 === 0 ? -1 : 1);
			return [x - lean, x + lean];
		};
		return weights.map((_, index) => {
			const [leftTop, leftBottom] = divider(index);
			const [rightTop, rightBottom] = divider(index + 1);
			const before = index === 0 ? 0 : GAP;
			const after = index === weights.length - 1 ? 0 : GAP;
			const above = row === 0 ? 0 : GAP;
			const below = row === rows.length - 1 ? 0 : GAP;
			const points = [
				[leftTop + before, edgeAt(row, leftTop) + above],
				[rightTop - after, edgeAt(row, rightTop) + above],
				[rightBottom - after, edgeAt(row + 1, rightBottom) - below],
				[leftBottom + before, edgeAt(row + 1, leftBottom) - below],
			];
			const xs = points.map(([x]) => x);
			const ys = points.map(([, y]) => y);
			const left = Math.min(...xs);
			const top = Math.min(...ys);
			const width = Math.max(...xs) - left;
			const height = Math.max(...ys) - top;
			const text = {
				left: Math.max(points[0][0], points[3][0]) - left + 34,
				right: left + width - Math.min(points[1][0], points[2][0]) + 30,
				bottom: top + height - Math.min(points[2][1], points[3][1]) + 26,
			};
			return {
				left,
				top,
				width,
				height,
				clipPath: `polygon(${points.map(([x, y]) => `${(((x - left) / width) * 100).toFixed(3)}% ${(((y - top) / height) * 100).toFixed(3)}%`).join(", ")})`,
				text: { ...text, width: width - text.left - text.right },
			};
		});
	});
}

/** Facts split over at most two rows; the upper one stays wide enough for its charts. */
export function splitRows<Item>(items: readonly Item[]): Item[][] {
	if (items.length === 0) {
		return [];
	}
	if (items.length <= 3) {
		return [[...items]];
	}
	const upper = Math.min(3, Math.floor(items.length / 2));
	return [items.slice(0, upper), items.slice(upper)];
}

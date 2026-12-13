import { useVirtualizer } from "@tanstack/react-virtual";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { chunk, posterColumns, stretchedColumns } from "@/mainview/lib/poster-wall";

/** Virtualized grid of tileWidth tiles, or with `stretch` tileWidth is the minimum and tiles fill the row. Scrolls inside the nearest ScrollArea viewport. */
export function PosterWall<T>({
	items,
	getKey,
	tileWidth: fixedWidth,
	stretch = false,
	rowHeight,
	gap = 12,
	renderTile,
}: {
	items: T[];
	getKey: (item: T) => string;
	tileWidth: number;
	stretch?: boolean;
	rowHeight: number | ((tileWidth: number) => number);
	gap?: number;
	renderTile: (item: T) => ReactNode;
}) {
	const rootRef = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(0);
	useEffect(() => {
		const node = rootRef.current;
		if (!node) {
			return;
		}
		// fixed-size tiles re-render only when the column count changes; stretched tiles follow every pixel
		const update = (next: number) => {
			setWidth((prev) => (!stretch && prev && posterColumns(prev, fixedWidth, gap) === posterColumns(next, fixedWidth, gap) ? prev : Math.floor(next)));
		};
		const observer = new ResizeObserver((entries) => {
			update(entries[0]?.contentRect.width ?? 0);
		});
		observer.observe(node);
		update(node.clientWidth);
		return () => {
			observer.disconnect();
		};
	}, [fixedWidth, stretch, gap]);
	const { columns, tileWidth } = stretch ? stretchedColumns(width || 640, fixedWidth, gap) : { columns: posterColumns(width || 640, fixedWidth, gap), tileWidth: fixedWidth };
	const lineHeight = typeof rowHeight === "function" ? rowHeight(tileWidth) : rowHeight;
	const lines = chunk(items, columns);
	const virtualizer = useVirtualizer({
		count: lines.length,
		getScrollElement: () => rootRef.current?.closest("[data-slot=scroll-area-viewport]") ?? null,
		estimateSize: () => lineHeight,
		overscan: 2,
	});
	// stretched rows change height with the width; drop the cached sizes
	// biome-ignore lint/correctness/useExhaustiveDependencies: lineHeight is the trigger, estimateSize reads it
	useEffect(() => {
		virtualizer.measure();
	}, [virtualizer, lineHeight]);
	return (
		<div ref={rootRef} className='relative w-full' style={{ height: virtualizer.getTotalSize() }}>
			{virtualizer.getVirtualItems().map((virtualRow) => {
				const line = lines[virtualRow.index];
				if (!line) {
					return null;
				}
				return (
					<ul
						key={virtualRow.index}
						className='absolute top-0 left-0 grid w-full'
						style={{ height: virtualRow.size, transform: `translateY(${virtualRow.start}px)`, gridTemplateColumns: `repeat(${columns}, ${tileWidth}px)`, gap }}>
						{line.map((item) => (
							<li key={getKey(item)}>{renderTile(item)}</li>
						))}
					</ul>
				);
			})}
		</div>
	);
}

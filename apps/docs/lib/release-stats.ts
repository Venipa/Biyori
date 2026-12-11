export interface BenchRow {
	label: string;
	before: string;
	after: string;
	/** Raw note cell, e.g. "~57x faster". */
	note: string;
	/** Speed-up pill text; the note, or computed from the two timings. Empty when nothing got faster. */
	pill: string;
	/** Multiplier from the pill ("57x"), null for other notes. */
	factor: number | null;
	/** Width of the "after" bar against the "before" bar (0..1). */
	ratio: number;
}

export interface BenchTable {
	title: string | null;
	caption: string | null;
	beforeLabel: string;
	afterLabel: string;
	rows: BenchRow[];
}

const UNIT_MS: Record<string, number> = { µs: 0.001, us: 0.001, ms: 1, s: 1000 };

/** "3.4 ms", "~2.6 s" to milliseconds; null for anything that is not a duration. */
export function parseDuration(text: string): number | null {
	const match = text.match(/^~?\s*([\d.,]+)\s*(µs|us|ms|s)$/i);
	if (!match) return null;
	const value = Number(match[1].replace(/,/g, ""));
	return Number.isFinite(value) ? value * UNIT_MS[match[2].toLowerCase()] : null;
}

/** Cells of a GFM row. Only the outer pipes are dropped, so empty header cells stay empty cells. */
function cells(line: string): string[] {
	return line
		.trim()
		.replace(/^\|/, "")
		.replace(/\|$/, "")
		.split(/(?<!\\)\|/)
		.map((cell) => cell.trim());
}

const isRow = (line: string | undefined) => line?.trim().startsWith("|") ?? false;
const isDivider = (line: string | undefined) => isRow(line) && /-/.test(line ?? "") && /^\|[\s|:-]+$/.test((line ?? "").trim());

function toRow([label = "", before = "", after = "", note = ""]: string[]): BenchRow | null {
	const from = parseDuration(before);
	const to = parseDuration(after);
	if (!label || from == null || to == null || from <= 0) return null;
	const factor = note.match(/(\d+(?:\.\d+)?)\s*x/i);
	const gain = from / Math.max(to, 1e-9);
	const pill = note || (gain >= 1.05 ? `~${gain >= 10 ? Math.round(gain) : gain.toFixed(1)}x faster` : "");
	return { label, before, after, note, pill, factor: factor ? Number(factor[1]) : null, ratio: Math.min(1, Math.max(0.02, to / from)) };
}

/**
 * First GFM table in a release body whose rows read "label | before | after | note" with durations in the
 * middle columns, plus the heading and last sentence above it. Null when the body has no such table.
 */
export function parseBenchTable(markdown: string | null | undefined): BenchTable | null {
	const lines = (markdown ?? "").split(/\r?\n/);
	for (let i = 0; i < lines.length - 1; i++) {
		if (!isRow(lines[i]) || !isDivider(lines[i + 1])) continue;
		const header = cells(lines[i]);
		const rows: BenchRow[] = [];
		let end = i + 2;
		for (; isRow(lines[end]); end++) {
			const row = toRow(cells(lines[end]));
			if (row) rows.push(row);
		}
		if (rows.length === 0) {
			i = end;
			continue;
		}
		const above = lines.slice(0, i);
		const heading = [...above].reverse().find((line) => /^#{1,6}\s+\S/.test(line));
		const paragraph = [...above].reverse().find((line) => line.trim() && !line.startsWith("#"));
		const sentence = paragraph
			?.split(/(?<=[.!?])\s+/)
			.pop()
			?.replace(/[:\s]+$/, "");
		return {
			title: heading?.replace(/^#+\s+/, "").trim() ?? null,
			caption: sentence || null,
			beforeLabel: header[1] || "Before",
			afterLabel: header[2] || "Now",
			rows,
		};
	}
	return null;
}

export type PlaybackSection = { kind: "opening" | "ending"; start: number; end: number };

/** The section playing at this position; its last second no longer counts, so a skip that lands a frame early is not offered again. */
export function activeSection(sections: readonly PlaybackSection[], position: number | null): PlaybackSection | null {
	return (position != null && sections.find(({ start, end }) => position >= start && position < end - 1)) || null;
}

const UNITS: Record<string, number> = {
	b: 1,
	kb: 1000,
	kib: 1024,
	mb: 1000 ** 2,
	mib: 1024 ** 2,
	gb: 1000 ** 3,
	gib: 1024 ** 3,
	tb: 1000 ** 4,
	tib: 1024 ** 4,
};

export function parseSizeBytes(value: string): number {
	const match = value.trim().match(/^([\d.,]+)\s*([a-z]+)?$/i);
	if (!match) {
		const digits = Number.parseInt(value.replace(/,/g, ""), 10);
		return Number.isFinite(digits) ? digits : 0;
	}
	const amount = Number.parseFloat(match[1].replace(/,/g, ""));
	if (!Number.isFinite(amount)) {
		return 0;
	}
	const unit = (match[2] ?? "b").toLowerCase();
	return Math.round(amount * (UNITS[unit] ?? 1));
}

/** Width first: a cropped widescreen rip (1920x804) is still 1080p. */
export function pixelsToHeight(width: number, height: number): number {
	if (width >= 3840) {
		return 2160;
	}
	if (width >= 2560) {
		return 1440;
	}
	if (width >= 1920) {
		return 1080;
	}
	if (width >= 1280) {
		return 720;
	}
	return height;
}

export function resolutionHeight(value: string): number {
	// 3-4 digit sides only: "2 x265" or "2x12" are not resolutions
	const pixels = value.match(/\b(\d{3,4})\s*x\s*(\d{3,4})\b/i);
	if (pixels) {
		return pixelsToHeight(Number.parseInt(pixels[1], 10), Number.parseInt(pixels[2], 10));
	}
	const named = value.match(/(\d{3,4})p/i);
	if (named) {
		return Number.parseInt(named[1], 10);
	}
	// a bare number only: parseInt would read "86 - Eighty Six - 05" as 86p
	const raw = value.match(/^\s*(\d+)\s*$/);
	return raw ? Number.parseInt(raw[1], 10) : 0;
}

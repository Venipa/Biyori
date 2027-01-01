import { useEffect } from "react";
import { mediaImageUrl } from "@/lib/media-url";
import type { MediaImageKind } from "@/lib/schemas/media-image";
import { Image, keepImages } from "@/mainview/components/ui/image";

type AnimeCoverProps = {
	id: number | null | undefined;
	kind?: MediaImageKind;
	sourceUrl?: string;
	coverUrl?: string;
	alt: string;
	className?: string;
	lazy?: boolean;
	/** kept in memory once shown and drawn together with the page, so coming back to it does not blink */
	instant?: boolean;
};

/** Loads the covers of titles that are about to be shown. */
export function keepCovers(shows: readonly { id: number; coverUrl?: string | null }[]): void {
	keepImages([...new Set(shows.map((show) => mediaImageUrl("cover", show.id, show.coverUrl ?? undefined)))]);
}

/** Served by the biyori-media:// protocol, so Chromium's image cache handles reuse across mounts and pages. */
export function AnimeCover({ id, kind = "cover", sourceUrl, coverUrl, alt, className, lazy = false, instant = false }: AnimeCoverProps) {
	const src = id == null ? null : mediaImageUrl(kind, id, sourceUrl || (kind === "cover" ? coverUrl : undefined));
	useEffect(() => {
		if (instant && src) {
			keepImages([src]);
		}
	}, [instant, src]);
	return (
		<div className={className}>
			{/* the image rounds itself: Chromium can drop the wrapper's rounded clip while a hover filter animates nearby */}
			<Image src={src} alt={alt} loading={lazy ? "lazy" : undefined} decoding={instant ? "sync" : "async"} className='size-full rounded-[inherit]' />
		</div>
	);
}

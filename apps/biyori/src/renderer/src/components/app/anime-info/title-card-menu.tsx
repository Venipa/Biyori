import type { ReactElement } from "react";
import type { RelatedMedia } from "@/lib/schemas/related-media";
import { AnimeItemCommands } from "@/mainview/components/app/anime-info/item-commands";
import { contextParts } from "@/mainview/components/app/now-playing/item-menu";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/mainview/components/ui/context-menu";

/** The right-click menu of a title card; `children` is the card's button. Books get none: the commands are for anime. */
export function TitleCardMenu({ media, onOpen, children }: { media: Pick<RelatedMedia, "id" | "title" | "mediaType">; onOpen: () => void; children: ReactElement }) {
	if (media.mediaType === "MANGA") {
		return children;
	}
	return (
		<ContextMenu>
			<ContextMenuTrigger render={children} />
			<ContextMenuContent className='min-w-56'>
				<AnimeItemCommands parts={contextParts} mode='discover' discover={{ id: media.id, title: media.title }} onInformation={onOpen} />
			</ContextMenuContent>
		</ContextMenu>
	);
}

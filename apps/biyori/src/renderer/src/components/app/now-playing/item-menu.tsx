import { useTranslation } from "@biyori/translations/react";
import { EllipsisIcon } from "lucide-react";
import { type ReactElement, useState } from "react";
import { AnimeItemCommands } from "@/mainview/components/app/anime-info/item-commands";
import { selectedFromContinue } from "@/mainview/components/app/now-playing/utils";
import { Button } from "@/mainview/components/ui/button";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger,
} from "@/mainview/components/ui/context-menu";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@/mainview/components/ui/dropdown-menu";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import type { ContinueWatchingItem } from "@/mainview/lib/now-playing-idle";

export const contextParts = {
	Item: ContextMenuItem,
	Sub: ContextMenuSub,
	SubTrigger: ContextMenuSubTrigger,
	SubContent: ContextMenuSubContent,
	Separator: ContextMenuSeparator,
	Shortcut: ContextMenuShortcut,
};

const dropdownParts = {
	Item: DropdownMenuItem,
	Sub: DropdownMenuSub,
	SubTrigger: DropdownMenuSubTrigger,
	SubContent: DropdownMenuSubContent,
	Separator: DropdownMenuSeparator,
	Shortcut: DropdownMenuShortcut,
};

function IdleCommands({ item, playNextEnabled, parts }: { item: ContinueWatchingItem; playNextEnabled: boolean; parts: typeof contextParts }) {
	const animeInfo = useAnimeInfoNav();
	return (
		<AnimeItemCommands
			parts={parts}
			mode='now-playing'
			showPlayNext={playNextEnabled}
			anime={selectedFromContinue(item)}
			onEdit={() => {
				animeInfo.open({ id: item.animeId, infoTab: "list" });
			}}
		/>
	);
}

export function IdleItemContextMenu({ item, playNextEnabled, render }: { item: ContinueWatchingItem; playNextEnabled: boolean; render: ReactElement }) {
	const [open, setOpen] = useState(false);
	return (
		<ContextMenu onOpenChange={setOpen}>
			<ContextMenuTrigger render={render} />
			<ContextMenuContent className='min-w-56'>{open ? <IdleCommands item={item} playNextEnabled={playNextEnabled} parts={contextParts} /> : null}</ContextMenuContent>
		</ContextMenu>
	);
}

export function IdleItemDropdown({ item, playNextEnabled, className }: { item: ContinueWatchingItem; playNextEnabled: boolean; className?: string }) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	return (
		<DropdownMenu onOpenChange={setOpen}>
			<DropdownMenuTrigger render={<Button variant='secondary' size='icon' className={className} aria-label={t("nowPlaying.moreActions")} />}>
				<EllipsisIcon />
			</DropdownMenuTrigger>
			<DropdownMenuContent align='start' className='min-w-56'>
				{open ? <IdleCommands item={item} playNextEnabled={playNextEnabled} parts={dropdownParts} /> : null}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

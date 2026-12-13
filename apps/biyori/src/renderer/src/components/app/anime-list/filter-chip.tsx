import { useTranslation } from "@biyori/translations/react";
import { XIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useEffect, useState } from "react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { FilterPillButton } from "@/mainview/components/ui/filter-pill-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/mainview/components/ui/popover";

const removeTransition = { duration: 0.18, ease: [0.16, 1, 0.3, 1] } as const;

export function ListFilterChip({
	label,
	value,
	onRemove,
	children,
	size = "xs",
	popover = false,
	openOnMount = false,
	onClose,
}: {
	label: string;
	value: string;
	onRemove: () => void;
	children: ReactNode;
	size?: "xs" | "sm";
	/** Editors with their own inputs/lists use a popover: menus steal typeahead and arrow keys. */
	popover?: boolean;
	/** A chip just added from the menu opens its editor so the value can be set right away. */
	openOnMount?: boolean;
	/** Editor closed (picked or not). */
	onClose?: () => void;
}) {
	const [hovered, setHovered] = useState(false);
	const { t } = useTranslation();
	const [menuOpen, setMenuOpen] = useState(false);
	// next tick: the add menu is still closing and returning focus, which would close a popover opened synchronously
	// biome-ignore lint/correctness/useExhaustiveDependencies: mount only, the prop is a one-shot signal
	useEffect(() => {
		if (!openOnMount) {
			return;
		}
		const id = window.setTimeout(() => setMenuOpen(true), 0);
		return () => window.clearTimeout(id);
	}, []);
	const showRemove = hovered || menuOpen;
	const iconSize = size === "sm" ? "icon-sm" : "icon-xs";
	const slotPx = size === "sm" ? 30 : 26;

	const [Root, Trigger, Content] = popover ? [Popover, PopoverTrigger, PopoverContent] : [DropdownMenu, DropdownMenuTrigger, DropdownMenuContent];

	return (
		<Root
			open={menuOpen}
			onOpenChange={(open) => {
				setMenuOpen(open);
				if (!open) {
					onClose?.();
				}
			}}>
			<div
				className='relative inline-flex items-center'
				onPointerEnter={() => {
					setHovered(true);
				}}
				onPointerLeave={() => {
					setHovered(false);
				}}
				onFocus={() => {
					setHovered(true);
				}}
				onBlur={(event) => {
					if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
						setHovered(false);
					}
				}}>
				<Trigger render={<FilterPillButton size={size} className='relative z-10' />}>
					<span className='text-muted-foreground'>{label}</span>
					<span className='min-w-0 truncate'>{value}</span>
				</Trigger>
				<AnimatePresence>
					{showRemove ? (
						<motion.div
							key='remove'
							className='relative z-0 overflow-hidden'
							initial={{ width: 0, opacity: 0 }}
							animate={{ width: slotPx, opacity: 1 }}
							exit={{ width: 0, opacity: 0 }}
							transition={removeTransition}>
							<div className='flex justify-end pl-0.5'>
								<FilterPillButton
									size={iconSize}
									aria-label={t("list.removeFilter", { label })}
									onClick={() => {
										window.setTimeout(onRemove, 0);
									}}>
									<XIcon />
								</FilterPillButton>
							</div>
						</motion.div>
					) : null}
				</AnimatePresence>
			</div>
			<Content align='start' className={popover ? "flex w-64 flex-col overflow-hidden" : "min-w-52 overflow-hidden p-0"}>
				{children}
			</Content>
		</Root>
	);
}

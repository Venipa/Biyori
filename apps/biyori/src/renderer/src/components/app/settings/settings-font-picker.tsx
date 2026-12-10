import { Combobox } from "@base-ui/react/combobox";
import { useTranslation } from "@biyori/translations/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { type CSSProperties, type RefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cssFontFamily } from "@/lib/font-family";
import { Input } from "@/mainview/components/ui/input";
import { popupMotion } from "@/mainview/components/ui/motion";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { selectTriggerClassName } from "@/mainview/components/ui/select";
import { Spinner } from "@/mainview/components/ui/spinner";
import { applyAppFont, loadFontFamilies } from "@/mainview/lib/app-font";
import { cn } from "@/mainview/lib/utils";

const ROW_HEIGHT = 32;
/** bundled with the app (@fontsource-variable/inter), so it is offered even when not installed */
const BUNDLED_INTER = "Inter Variable";
/** hovering or arrowing through the list previews each font app-wide once it rests this long */
const PREVIEW_DELAY_MS = 120;
type Virtualizer = ReturnType<typeof useVirtualizer<Element, Element>>;

function fontStyle(name: string): CSSProperties | undefined {
	return name ? { fontFamily: cssFontFamily(name) } : undefined;
}

type SettingsFontPickerProps = {
	id?: string;
	/** "" = system default */
	value: string;
	onValueChange: (value: string) => void;
	"aria-invalid"?: boolean;
};

export function SettingsFontPicker({ id, value, onValueChange, "aria-invalid": ariaInvalid }: SettingsFontPickerProps) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [fonts, setFonts] = useState<string[] | null>(null);
	const [failed, setFailed] = useState(false);
	const virtualizerRef = useRef<Virtualizer | null>(null);
	const previewTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	// latest committed font; a pick updates it before the popup closes so closing never flashes the old font
	const currentRef = useRef(value);
	currentRef.current = value;

	function previewFont(name: string): void {
		clearTimeout(previewTimer.current);
		previewTimer.current = setTimeout(() => applyAppFont(name), PREVIEW_DELAY_MS);
	}

	function endPreview(): void {
		clearTimeout(previewTimer.current);
		applyAppFont(currentRef.current);
	}

	useEffect(() => () => clearTimeout(previewTimer.current), []);

	useEffect(() => {
		if (!open || fonts) {
			return;
		}
		let live = true;
		loadFontFamilies().then(
			(list) => live && setFonts(list),
			() => {
				if (live) {
					setFailed(true);
					setFonts([]);
				}
			},
		);
		return () => {
			live = false;
		};
	}, [open, fonts]);

	const items = useMemo(() => {
		// System default and the bundled Inter stay on top; an installed Inter would only duplicate it
		const list = (fonts ?? []).filter((name) => name !== "Inter" && name !== BUNDLED_INTER);
		const pinned = ["", BUNDLED_INTER];
		return value && !pinned.includes(value) && !list.includes(value) ? [...pinned, value, ...list] : [...pinned, ...list];
	}, [fonts, value]);
	const notInstalled = Boolean(value) && value !== BUNDLED_INTER && fonts !== null && !failed && !fonts.includes(value);
	const label = (name: string) => (name === BUNDLED_INTER ? "Inter" : name || t("settings.application.fontSystemDefault"));

	return (
		<Combobox.Root
			virtualized
			items={items}
			value={value}
			onValueChange={(next) => {
				if (typeof next === "string") {
					currentRef.current = next;
					onValueChange(next);
				}
			}}
			open={open}
			onOpenChange={(next) => {
				setOpen(next);
				if (!next) {
					endPreview();
				}
			}}
			itemToStringLabel={label}
			onItemHighlighted={(item, { reason, index }) => {
				// pointer left the list: fall back to the current font
				previewFont(typeof item === "string" ? item : currentRef.current);
				const virtualizer = virtualizerRef.current;
				if (item === undefined || !virtualizer) {
					return;
				}
				const isEnd = index === virtualizer.options.count - 1;
				// base-ui moves the highlight; only wrap-around and the initial highlight need a manual scroll
				if (reason === "none" || (reason === "keyboard" && (index === 0 || isEnd))) {
					queueMicrotask(() => virtualizer.scrollToIndex(index, { align: isEnd ? "start" : "end" }));
				}
			}}>
			<Combobox.Trigger id={id} data-size='sm' aria-invalid={ariaInvalid || undefined} className={selectTriggerClassName}>
				<span className='flex min-w-0 flex-1 gap-1.5 text-left'>
					<span className='truncate' style={fontStyle(value)}>
						{label(value)}
					</span>
					{notInstalled ? <span className='shrink-0 text-muted-foreground'>{t("settings.application.fontNotInstalled")}</span> : null}
				</span>
				<ChevronDownIcon className='pointer-events-none size-4 text-muted-foreground' />
			</Combobox.Trigger>
			<Combobox.Portal>
				<Combobox.Positioner align='start' sideOffset={4} className='isolate z-50'>
					<Combobox.Popup
						className={cn(
							popupMotion,
							"flex w-72 max-w-(--available-width) flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10",
						)}>
						<div className='p-1'>
							<Combobox.Input render={<Input className='h-7' />} placeholder={t("settings.application.fontSearch")} />
						</div>
						{fonts === null ? (
							<div className='flex items-center gap-2 px-2.5 py-1.5 text-sm text-muted-foreground'>
								<Spinner size='sm' />
								{t("settings.application.fontLoading")}
							</div>
						) : null}
						{failed ? <p className='px-2.5 py-1.5 text-xs text-muted-foreground'>{t("settings.application.fontListUnavailable")}</p> : null}
						<Combobox.Empty className='px-2.5 py-2 text-sm text-muted-foreground empty:hidden'>{t("settings.application.fontNoneFound")}</Combobox.Empty>
						<Combobox.List>
							<FontList open={open} label={label} virtualizerRef={virtualizerRef} />
						</Combobox.List>
					</Combobox.Popup>
				</Combobox.Positioner>
			</Combobox.Portal>
		</Combobox.Root>
	);
}

function FontList({ open, label, virtualizerRef }: { open: boolean; label: (name: string) => string; virtualizerRef: RefObject<Virtualizer | null> }) {
	const filtered = Combobox.useFilteredItems<string>();
	const contentRef = useRef<HTMLDivElement>(null);
	const virtualizer = useVirtualizer({
		enabled: open,
		count: filtered.length,
		getScrollElement: () => contentRef.current?.closest("[data-slot=scroll-area-viewport]") ?? null,
		estimateSize: () => ROW_HEIGHT,
		overscan: 8,
		paddingStart: 4,
		paddingEnd: 4,
		scrollPaddingStart: 4,
		scrollPaddingEnd: 4,
	});
	virtualizerRef.current = virtualizer;
	// stable callback: an inline ref re-runs every render and measure() would loop
	const contentRefCallback = useCallback(
		(node: HTMLDivElement | null) => {
			contentRef.current = node;
			if (node) {
				virtualizer.measure();
			}
		},
		[virtualizer],
	);
	const total = virtualizer.getTotalSize();
	if (filtered.length === 0) {
		return null;
	}
	return (
		<ScrollArea
			className='h-[min(22rem,var(--total-size))] max-h-(--available-height)'
			viewportClassName='overscroll-contain'
			style={{ "--total-size": `${total}px` } as CSSProperties}>
			<div role='presentation' className='relative w-full' style={{ height: total }} ref={contentRefCallback}>
				{virtualizer.getVirtualItems().map((row) => {
					const name = filtered[row.index] ?? "";
					return (
						<Combobox.Item
							key={row.key}
							index={row.index}
							value={name}
							aria-setsize={filtered.length}
							aria-posinset={row.index + 1}
							className='absolute inset-x-1 top-0 flex cursor-default items-center gap-1.5 rounded-md pr-8 pl-1.5 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground'
							style={{ height: row.size, transform: `translateY(${row.start}px)`, ...fontStyle(name) }}>
							<span className='truncate'>{label(name)}</span>
							<Combobox.ItemIndicator className='pointer-events-none absolute right-2 flex size-4 items-center justify-center'>
								<CheckIcon className='size-4' />
							</Combobox.ItemIndicator>
						</Combobox.Item>
					);
				})}
			</div>
		</ScrollArea>
	);
}

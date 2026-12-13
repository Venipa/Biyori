import { useTranslation } from "@biyori/translations/react";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { createContext, type ReactElement, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { Badge } from "@/mainview/components/ui/badge";
import { Hint } from "@/mainview/components/ui/hint";
import { isPopupOpen } from "@/mainview/lib/open-popup";
import { cn } from "@/mainview/lib/utils";

const saveBarFrameVariants = cva("pointer-events-none absolute inset-x-0 z-10 flex", {
	variants: {
		variant: {
			/** frosted pill centred above the content (default) */
			island: "bottom-4 justify-center px-4",
			/** full-width strip along the bottom edge, lists the changes as chips */
			docked: "bottom-0 justify-stretch overflow-hidden",
		},
	},
	defaultVariants: { variant: "island" },
});

const saveBarPanelVariants = cva("pointer-events-auto min-w-0 items-center border", {
	variants: {
		variant: {
			island: "max-w-[min(100%,46rem)] border-foreground/15 bg-popover/80 shadow-xl shadow-black/50 backdrop-blur-xl",
			docked: "flex w-full max-w-none gap-3 rounded-none border-x-0 border-b-0 bg-card px-4 py-2.5 text-sm shadow-[0_-10px_30px_rgb(0_0_0/0.35)]",
		},
		/** island only; docked keeps one size */
		size: { sm: "", md: "", lg: "" },
		/** island only: "two" puts the changes under the status line and the actions to the right of both */
		rows: { one: "", two: "" },
		/** island "two" only: the full change list is open, the pill grows into a card */
		expanded: { true: "", false: "" },
	},
	compoundVariants: [
		{ variant: "island", rows: "one", class: "flex rounded-full" },
		{ variant: "island", rows: "two", class: "grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_auto] gap-y-0.5" },
		{ variant: "island", rows: "one", size: "sm", class: "gap-2 py-1 pr-1 pl-3 text-xs" },
		{ variant: "island", rows: "one", size: "md", class: "gap-3 py-1.5 pr-1.5 pl-4 text-sm" },
		{ variant: "island", rows: "one", size: "lg", class: "gap-4 py-2 pr-2 pl-5 text-base" },
		{ variant: "island", rows: "two", size: "sm", class: "gap-x-2 rounded-2xl py-1.5 pr-1.5 pl-3 text-xs" },
		{ variant: "island", rows: "two", size: "md", class: "gap-x-3 rounded-3xl py-2 pr-2 pl-4 text-sm" },
		{ variant: "island", rows: "two", size: "lg", class: "gap-x-4 rounded-[1.75rem] py-2.5 pr-2.5 pl-5 text-base" },
		{ variant: "island", rows: "two", expanded: true, class: "relative flex w-[min(100%,30rem)] flex-col items-stretch gap-2 pt-3" },
	],
	defaultVariants: { variant: "island", size: "md", rows: "one", expanded: false },
});

/** Button sizes follow the island size; "two" rows: actions span both rows on the right. */
/**
 * Buttons fill the pill's height and use concentric corners (pill radius minus its padding),
 * except in the open card, where they keep their own height.
 */
const saveBarActionsVariants = cva("ml-auto flex shrink-0 items-center gap-1.5", {
	variants: {
		variant: { island: "[&_button]:rounded-full", docked: "" },
		size: { sm: "", md: "", lg: "" },
		rows: { one: "", two: "" },
		expanded: { true: "", false: "" },
	},
	compoundVariants: [
		{ variant: "island", size: "sm", class: "[&_button]:h-6 [&_button]:px-3 [&_button]:text-xs" },
		{ variant: "island", size: "md", class: "[&_button]:px-4" },
		{ variant: "island", size: "lg", class: "[&_button]:h-9 [&_button]:px-5 [&_button]:text-sm" },
		{ variant: "island", expanded: false, class: "self-stretch [&_button]:h-auto [&_button]:self-stretch" },
		{ variant: "island", rows: "two", expanded: false, class: "col-start-2 row-span-2 row-start-1" },
		// two-row radius (style) minus right padding: sm 16-6, md 24-8, lg 28-10
		{ variant: "island", rows: "two", size: "sm", class: "[&_button]:rounded-[10px]" },
		{ variant: "island", rows: "two", size: "md", class: "[&_button]:rounded-[16px]" },
		{ variant: "island", rows: "two", size: "lg", class: "[&_button]:rounded-[18px]" },
	],
	defaultVariants: { variant: "island", size: "md", rows: "one", expanded: false },
});

const saveBarDotVariants = cva("size-2 shrink-0 rounded-full", {
	variants: {
		tone: {
			dirty: "bg-amber-400",
			pending: "animate-pulse bg-amber-400 motion-reduce:animate-none",
			error: "bg-destructive",
		},
	},
	defaultVariants: { tone: "dirty" },
});

const saveBarChangesVariants = cva("min-w-0", {
	variants: {
		variant: {
			island: "truncate text-xs text-muted-foreground",
			docked: "flex flex-wrap items-center gap-1",
		},
	},
	defaultVariants: { variant: "island" },
});

const saveBarMotion = {
	island: {
		initial: { opacity: 0, scale: 0.96, y: 12 },
		animate: { opacity: 1, scale: 1, y: 0 },
		exit: { opacity: 0, scale: 0.96, y: 12 },
	},
	docked: {
		initial: { opacity: 0, y: "100%" },
		animate: { opacity: 1, y: 0 },
		exit: { opacity: 0, y: "100%" },
	},
} as const;

/** one spring for the panel and its children, so the morph moves as one piece */
const saveBarLayoutTransition = { type: "spring", bounce: 0, duration: 0.38 } as const;
const saveBarTransition = { duration: 0.18, ease: [0.16, 1, 0.3, 1], layout: saveBarLayoutTransition } as const;
/** children follow the panel's layout animation by position only, so text never stretches */
const saveBarChild = { layout: "position", transition: { layout: saveBarLayoutTransition } } as const;
/** two-row island corner radius per size; set as a style so motion can correct it while the panel scales */
const saveBarTwoRowRadius = { sm: 16, md: 24, lg: 28 } as const;

export type SaveBarVariant = NonNullable<VariantProps<typeof saveBarFrameVariants>["variant"]>;
export type SaveBarSize = NonNullable<VariantProps<typeof saveBarPanelVariants>["size"]>;
export type SaveBarRows = NonNullable<VariantProps<typeof saveBarPanelVariants>["rows"]>;
export type SaveBarTone = NonNullable<VariantProps<typeof saveBarDotVariants>["tone"]>;

type SaveBarLayout = { variant: SaveBarVariant; size: SaveBarSize; rows: SaveBarRows; expanded: boolean; setExpanded: (expanded: boolean) => void };
const SaveBarVariantContext = createContext<SaveBarLayout>({ variant: "island", size: "md", rows: "one", expanded: false, setExpanded: () => undefined });

/** One unsaved field; `from`/`to` are the shown values. */
export type SaveBarChange = { label: string; from?: string; to?: string };

/** Short values read "Score 66 → 80"; long ones (notes, paths) only name the field on one line. */
function changeShort(change: SaveBarChange): string {
	const short = (value?: string) => value != null && value.length <= 16;
	return change.to != null && short(change.to) && (change.from == null || short(change.from)) ? `${change.label} ${change.from ?? "–"} → ${change.to}` : change.label;
}

/** Changes listed on the closed two-row island before "+N more". */
const TWO_ROW_SHOWN = 2;

/**
 * Unsaved-changes bar, positioned against the nearest relative parent.
 * `onSaveShortcut` binds Ctrl/Cmd+S while the bar is open.
 */
export function SaveBar({
	open,
	variant = "island",
	size = "md",
	rows = "one",
	onSaveShortcut,
	children,
	className,
}: {
	open: boolean;
	variant?: SaveBarVariant;
	/** island only */
	size?: SaveBarSize;
	/** island only */
	rows?: SaveBarRows;
	onSaveShortcut?: () => void;
	children: ReactNode;
	className?: string;
}) {
	const motionProps = saveBarMotion[variant];
	const [expandedState, setExpanded] = useState(false);
	const expanded = expandedState && open && variant === "island" && rows === "two";
	useEffect(() => {
		if (!open) {
			setExpanded(false);
		}
	}, [open]);
	useEffect(() => {
		if (!expanded) {
			return;
		}
		// capture: Esc folds the list before the page's own Esc (close the title) sees it
		const onKey = (event: KeyboardEvent) => {
			// an open select or menu inside the page gets its own Escape
			if (event.key === "Escape" && !isPopupOpen()) {
				event.preventDefault();
				event.stopImmediatePropagation();
				setExpanded(false);
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [expanded]);
	const frameRef = useRef<HTMLDivElement>(null);
	const shortcutRef = useRef(onSaveShortcut);
	shortcutRef.current = onSaveShortcut;
	const hasShortcut = Boolean(onSaveShortcut);
	useEffect(() => {
		if (!open || !hasShortcut) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			// a bar under an inert page (settings beneath an open title) is not the one being looked at
			if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s" && !frameRef.current?.closest("[inert]")) {
				event.preventDefault();
				shortcutRef.current?.();
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, hasShortcut]);
	return (
		<SaveBarVariantContext value={{ variant, size, rows, expanded, setExpanded }}>
			<div ref={frameRef} className={saveBarFrameVariants({ variant })}>
				<AnimatePresence>
					{open ? (
						<motion.div
							key='save-bar'
							role='status'
							aria-live='polite'
							layout
							style={variant === "island" && rows === "two" ? { borderRadius: saveBarTwoRowRadius[size] } : undefined}
							className={cn(saveBarPanelVariants({ variant, size, rows, expanded }), className)}
							initial={motionProps.initial}
							animate={motionProps.animate}
							exit={motionProps.exit}
							transition={saveBarTransition}>
							{children}
						</motion.div>
					) : null}
				</AnimatePresence>
			</div>
		</SaveBarVariantContext>
	);
}

/** Status dot and the headline ("2 unsaved changes", "Could not save"). */
export function SaveBarStatus({ tone, children }: { tone?: SaveBarTone; children: ReactNode }) {
	const { variant, rows, expanded } = useContext(SaveBarVariantContext);
	return (
		<motion.span {...saveBarChild} className={cn("flex shrink-0 items-center gap-2", variant === "island" && rows === "two" && !expanded && "col-start-1 row-start-1")}>
			<span aria-hidden className={saveBarDotVariants({ tone })} />
			<span className='font-semibold whitespace-nowrap'>{children}</span>
		</motion.span>
	);
}

/** What changed (or why saving failed): one line on the island, chips when docked; the two-row island opens the full list. */
export function SaveBarChanges({ items, error, className }: { items: SaveBarChange[]; error?: string | null; className?: string }) {
	const { t } = useTranslation();
	const { variant, rows, expanded, setExpanded } = useContext(SaveBarVariantContext);
	const twoRow = variant === "island" && rows === "two";
	const place = twoRow && !expanded ? "col-start-1 row-start-2 pl-4" : "";
	if (error) {
		return (
			<span title={error} className={cn("min-w-0 truncate text-xs text-destructive", place, className)}>
				{error}
			</span>
		);
	}
	if (items.length === 0) {
		return null;
	}
	if (variant === "docked") {
		return (
			<span className={cn(saveBarChangesVariants({ variant }), className)}>
				{items.map((item) => (
					<Badge key={item.label} variant='secondary'>
						{changeShort(item)}
					</Badge>
				))}
			</span>
		);
	}
	if (twoRow && expanded) {
		return (
			<>
				<motion.button
					{...saveBarChild}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					type='button'
					aria-expanded
					aria-label={t("common.hideChanges")}
					title={t("common.hideChanges")}
					onClick={() => setExpanded(false)}
					className='absolute top-2 right-2 grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-foreground/10 hover:text-foreground'>
					<ChevronUpIcon className='size-4' />
				</motion.button>
				<motion.ul
					{...saveBarChild}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1, transition: { delay: 0.08, duration: 0.2 } }}
					className={cn("flex min-w-0 flex-col gap-1 pl-4 text-xs", className)}>
					{items.map((item) => (
						<li key={item.label} className='flex min-w-0 items-baseline gap-1.5'>
							<span className='shrink-0 text-muted-foreground'>{item.label}</span>
							{item.from ? <s className='min-w-0 truncate text-muted-foreground'>{item.from}</s> : null}
							{item.from && item.to ? <span className='shrink-0 text-muted-foreground'>→</span> : null}
							<span title={item.to} className='min-w-0 truncate font-medium'>
								{item.to ?? "–"}
							</span>
						</li>
					))}
				</motion.ul>
			</>
		);
	}
	const hidden = twoRow ? Math.max(0, items.length - TWO_ROW_SHOWN) : 0;
	const line = (hidden > 0 ? items.slice(0, TWO_ROW_SHOWN) : items).map(changeShort).join(" · ");
	return (
		<motion.span
			{...saveBarChild}
			initial={twoRow ? { opacity: 0 } : false}
			animate={{ opacity: 1, transition: { delay: 0.08, duration: 0.2 } }}
			className={cn("flex min-w-0 items-center gap-1.5", place)}>
			<span title={items.map(changeShort).join(" · ")} className={cn(saveBarChangesVariants({ variant }), className)}>
				{line}
			</span>
			{hidden > 0 ? (
				<button
					type='button'
					aria-expanded={false}
					onClick={() => setExpanded(true)}
					className='flex shrink-0 items-center gap-0.5 rounded-full px-1.5 text-xs font-medium text-foreground hover:bg-foreground/10'>
					{t("common.moreChanges", { count: hidden })}
					<ChevronDownIcon className='size-3.5' />
				</button>
			) : null}
		</motion.span>
	);
}

/** Right-aligned actions (Discard, Save); pill-shaped buttons on the island. */
export function SaveBarActions({ children }: { children: ReactNode }) {
	const { variant, size, rows, expanded } = useContext(SaveBarVariantContext);
	return (
		<motion.span {...saveBarChild} className={cn(saveBarActionsVariants({ variant, size, rows, expanded }))}>
			{children}
		</motion.span>
	);
}

const isMac = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);

/** Wraps the Save button: the shortcut (and an optional note) show in a delayed tooltip. */
export function SaveBarSaveHint({ note, children }: { note?: string; children: ReactElement }) {
	const keys = isMac ? "⌘S" : "Ctrl+S";
	return (
		<Hint content={note ? `${note} · ${keys}` : keys} delay={700}>
			{children}
		</Hint>
	);
}

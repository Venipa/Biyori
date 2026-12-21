import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useTranslation } from "@biyori/translations/react";
import {
	BookOpenIcon,
	CheckIcon,
	ChevronDownIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	CopyIcon,
	DownloadIcon,
	ImagesIcon,
	LayoutDashboardIcon,
	PauseIcon,
	XIcon,
} from "lucide-react";
import { type ReactElement, type RefObject, useEffect, useRef, useState } from "react";
import { mediaImageUrl } from "@/lib/media-url";
import { CARD_RADIUS, RecapCard, type RecapData, type RecapFormat, type RecapKind, type RecapProfile, type RecapQuality } from "@/mainview/components/app/recap/recap-card";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import type { AccountService } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/mainview/components/ui/dropdown-menu";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

const CARD_MS = 7000;
// a press shorter than this is a tap (next / back); longer is a hold (pause)
const TAP_MS = 250;
// fits the height left by the bars, and the width left by the arrows at narrow windows
const CARD_HEIGHT = "min(calc(100vh - var(--app-toolbar-height) - 10rem), 880px, calc((100vw - 8rem) * 16 / 9))";
// one focus style for every overlay control: white/60 stays above 3:1 on the dark blurred backdrop
const RING = "focus-visible:border-transparent focus-visible:ring-3 focus-visible:ring-white/60";

function useFlash(): [string | null, (key: string) => void] {
	const [flash, setFlash] = useState<string | null>(null);
	useEffect(() => {
		if (!flash) {
			return;
		}
		const timer = window.setTimeout(() => setFlash(null), 2000);
		return () => window.clearTimeout(timer);
	}, [flash]);
	return [flash, setFlash];
}

/** Export format and quality: one of two, in the story header. */
function Choice<Value extends string>({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: Value;
	options: ReadonlyArray<readonly [Value, string]>;
	onChange: (value: Value) => void;
}): ReactElement {
	return (
		<div role='group' aria-label={label} className='flex rounded-lg bg-white/10 p-0.5'>
			{options.map(([option, text]) => (
				<Button
					key={option}
					size='sm'
					variant='ghost'
					aria-pressed={value === option}
					className={cn("text-white/75 hover:bg-white/10 hover:text-white", RING, value === option && "bg-white text-black hover:bg-white hover:text-black dark:hover:bg-white")}
					onClick={() => onChange(option)}>
					{text}
				</Button>
			))}
		</div>
	);
}

/** One way to save the whole year. */
function SaveOption({ icon, title, hint, onClick }: { icon: ReactElement; title: string; hint: string; onClick: () => void }): ReactElement {
	return (
		<DropdownMenuItem className='gap-2.5 px-2 py-1.5' onClick={onClick}>
			{icon}
			<span className='flex flex-col'>
				<span>{title}</span>
				<span className='text-xs text-muted-foreground'>{hint}</span>
			</span>
		</DropdownMenuItem>
	);
}

/** Copy / Save under the card; the summary adds a menu that saves the whole year. */
function StoryActions({ recap, kind, format, quality, last }: { recap: RecapData; kind: RecapKind; format: RecapFormat; quality: RecapQuality; last: boolean }): ReactElement {
	const { t } = useTranslation();
	const [flash, setFlash] = useFlash();
	const [error, setError] = useState<string | null>(null);
	const fail = (failure: { message: string }) => setError(failure.message);
	const clear = () => setError(null);
	const copy = trpc.recap.copy.useMutation({ onMutate: clear, onSuccess: () => setFlash("copy"), onError: fail });
	const save = trpc.recap.save.useMutation({ onMutate: clear, onSuccess: (result) => (result.saved > 0 ? setFlash("save") : undefined), onError: fail });
	const saveWhole = trpc.recap.save.useMutation({ onMutate: clear, onSuccess: (result) => (result.saved > 0 ? setFlash("all") : undefined), onError: fail });
	const pickFolder = trpc.recap.pickFolder.useMutation();
	const saveToFolder = trpc.recap.saveToFolder.useMutation();
	// cards rendered so far while Save all runs; null when idle
	const [rendered, setRendered] = useState<number | null>(null);
	const closed = useRef(false);
	useEffect(() => {
		closed.current = false;
		return () => {
			closed.current = true;
		};
	}, []);
	const saveAll = async () => {
		clear();
		try {
			if (!(await pickFolder.mutateAsync()).ok) {
				return;
			}
			setRendered(0);
			for (const [index, card] of recap.cards.entries()) {
				// closing the story stops Save all
				if (closed.current) {
					return;
				}
				await saveToFolder.mutateAsync({ year: recap.year, kind: card, format, quality, position: index + 1 });
				setRendered(index + 1);
			}
			setFlash("all");
		} catch (failure) {
			fail(failure instanceof Error ? failure : { message: String(failure) });
		} finally {
			setRendered(null);
		}
	};
	const input = { year: recap.year, kind, format, quality };
	const pill = cn("bg-white/12 text-white hover:bg-white/20", RING);
	return (
		// w-0 min-w-full: a row wider than the card must not push the arrows and neighbours apart
		<div className='flex w-0 min-w-full flex-col items-center gap-2'>
			<div className='flex w-max max-w-[calc(100vw-2rem)] flex-wrap justify-center gap-2'>
				<Button size='sm' variant='secondary' shape='pill' className={pill} loading={copy.isPending} onClick={() => copy.mutate(input)}>
					{flash === "copy" ? <CheckIcon data-icon='inline-start' /> : <CopyIcon data-icon='inline-start' />}
					{flash === "copy" ? t("recap.copied") : t("recap.copy")}
				</Button>
				<Button size='sm' variant='secondary' shape='pill' className={pill} loading={save.isPending} onClick={() => save.mutate(input)}>
					{flash === "save" ? <CheckIcon data-icon='inline-start' /> : <DownloadIcon data-icon='inline-start' />}
					{flash === "save" ? t("recap.saved") : t("recap.saveImage")}
				</Button>
				{last ? (
					<DropdownMenu>
						<DropdownMenuTrigger
							render={
								<Button
									size='sm'
									shape='pill'
									className={cn("relative overflow-hidden", RING)}
									loading={pickFolder.isPending || saveWhole.isPending}
									disabled={rendered !== null || pickFolder.isPending || saveWhole.isPending}
								/>
							}>
							{flash === "all" ? <CheckIcon data-icon='inline-start' /> : <ImagesIcon data-icon='inline-start' />}
							<span className='tabular-nums'>
								{rendered !== null ? t("recap.rendering", { current: rendered, total: recap.cards.length }) : flash === "all" ? t("recap.saved") : t("recap.saveYear")}
							</span>
							<ChevronDownIcon data-icon='inline-end' />
							{rendered !== null ? (
								<span
									aria-hidden
									className='absolute inset-x-0 bottom-0 h-0.5 origin-left bg-current transition-transform duration-300'
									style={{ transform: `scaleX(${rendered / recap.cards.length})` }}
								/>
							) : null}
						</DropdownMenuTrigger>
						<DropdownMenuContent side='top' align='end' className='w-auto min-w-64'>
							<SaveOption icon={<ImagesIcon />} title={t("recap.saveSeparate")} hint={t("recap.saveSeparateHint", { count: recap.cards.length })} onClick={() => void saveAll()} />
							<SaveOption
								icon={<LayoutDashboardIcon />}
								title={t("recap.saveCards")}
								hint={t("recap.saveCardsHint")}
								onClick={() => saveWhole.mutate({ ...input, kind: "cards" })}
							/>
							<SaveOption icon={<BookOpenIcon />} title={t("recap.saveManga")} hint={t("recap.saveMangaHint")} onClick={() => saveWhole.mutate({ ...input, kind: "manga" })} />
						</DropdownMenuContent>
					</DropdownMenu>
				) : null}
			</div>
			{error ? (
				<p role='alert' className='max-w-80 text-center text-xs text-destructive'>
					{t("recap.exportFailed")}: {error}
				</p>
			) : null}
		</div>
	);
}

/** Instagram-style recap over the window (picks 1B, 3B, 5C): 7 s per card, tap the halves to skip, hold to pause. */
export function RecapStory({
	recap,
	service,
	profile,
	open,
	onOpenChange,
	returnFocus,
}: {
	recap: RecapData;
	service: AccountService;
	profile: RecapProfile;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** gets focus back on close, without a focus ring even after Esc (owner request) */
	returnFocus?: RefObject<HTMLElement | null>;
}): ReactElement {
	const { t } = useTranslation();
	const kinds = recap.cards;
	const [index, setIndex] = useState(0);
	const [held, setHeld] = useState(false);
	const [hoverActions, setHoverActions] = useState(false);
	const [format, setFormat] = useState<RecapFormat>("story");
	const [quality, setQuality] = useState<RecapQuality>("1080p");
	const pressedAt = useRef(0);
	const popupRef = useRef<HTMLDivElement>(null);
	const kind = kinds[Math.min(index, kinds.length - 1)] ?? "summary";
	const last = index >= kinds.length - 1;
	const paused = held || hoverActions;
	const go = (delta: number) => setIndex((current) => Math.max(0, Math.min(kinds.length - 1, current + delta)));
	const backdrop = recap.backdrops[kind];

	useEffect(() => {
		if (open) {
			setIndex(0);
		}
	}, [open]);

	useEffect(() => {
		if (!open) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			// an open save menu keeps its own keys
			if (event.target instanceof Element && event.target.closest("[role=menu]")) {
				return;
			}
			// Space on a focused button presses that button
			if (event.key === " " && event.target instanceof HTMLButtonElement) {
				return;
			}
			if (event.key === "ArrowRight" || event.key === " ") {
				event.preventDefault();
				go(1);
			} else if (event.key === "ArrowLeft") {
				event.preventDefault();
				go(-1);
			}
		};
		// capture: the Base UI popup stops keydown from bubbling past it, so real keys never reached a bubble listener
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	});

	const peek = (offset: number) => {
		const other = kinds[index + offset];
		const size = { height: `calc(${CARD_HEIGHT} * 0.66)` };
		if (!other) {
			return <div aria-hidden className='hidden aspect-9/16 shrink-0 lg:block' style={size} />;
		}
		return (
			<button
				type='button'
				// the arrow beside it is the tab stop; this is a pointer shortcut
				tabIndex={-1}
				aria-label={offset < 0 ? t("recap.previous") : t("recap.next")}
				className={cn(
					"hidden aspect-9/16 shrink-0 opacity-40 saturate-50 transition-[opacity,scale,filter] duration-200 ease-out outline-none hover:scale-[1.02] hover:opacity-75 hover:saturate-100 focus-visible:opacity-75 focus-visible:ring-3 focus-visible:ring-white/60 lg:block",
					CARD_RADIUS,
				)}
				style={size}
				onClick={() => go(offset)}>
				<RecapCard recap={recap} kind={other} service={service} profile={profile} />
			</button>
		);
	};

	const arrow = cn("rounded-full bg-white/10 text-white hover:bg-white/20 hover:text-white disabled:opacity-25", RING);

	return (
		<DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
			<DialogPrimitive.Portal>
				<DialogPrimitive.Popup
					ref={popupRef}
					// start on the stage so Space / arrows drive the story instead of the first header control
					initialFocus={popupRef}
					// focusVisible: false keeps the Play button ringless after Esc; returning false stops Base UI refocusing with a ring
					finalFocus={() => {
						// focusVisible is in Chromium but not yet in TypeScript's DOM lib
						returnFocus?.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
						return false;
					}}
					className='fixed inset-x-0 top-(--app-toolbar-height) bottom-0 z-50 flex flex-col overflow-hidden bg-black text-white outline-none'>
					{backdrop?.coverUrl ? (
						<img
							key={kind}
							src={mediaImageUrl("cover", backdrop.id, backdrop.coverUrl)}
							alt=''
							aria-hidden
							className='recap-fade pointer-events-none absolute inset-0 -z-10 size-full scale-110 object-cover opacity-35 blur-3xl'
						/>
					) : null}
					<div className='flex h-12 shrink-0 items-center gap-3 px-3 sm:px-4'>
						<DialogPrimitive.Title className='flex min-w-0 items-baseline gap-2 text-sm font-medium text-white/85'>
							<span className='truncate'>{t("recap.pageTitle", { year: recap.year })}</span>
							<span className='text-[0.875rem] text-white/75 tabular-nums'>
								{Math.min(index, kinds.length - 1) + 1} / {kinds.length}
							</span>
						</DialogPrimitive.Title>
						<div className='ml-auto flex items-center gap-2'>
							<span className='text-[0.875rem] text-white/75'>{t("recap.exportAs")}</span>
							<Choice
								label={t("recap.exportAs")}
								value={format}
								options={[
									["story", t("recap.formatStory")],
									["post", t("recap.formatPost")],
								]}
								onChange={setFormat}
							/>
							<Choice
								label={t("recap.quality")}
								value={quality}
								options={[
									["1080p", "1080p"],
									["4k", "4K"],
								]}
								onChange={setQuality}
							/>
						</div>
						<DialogPrimitive.Close
							render={<Button size='icon-sm' variant='ghost' className={cn("text-white/80 hover:bg-white/10 hover:text-white", RING)} aria-label={t("recap.close")} />}>
							<XIcon />
						</DialogPrimitive.Close>
					</div>
					<PanelBoundary>
						<div className='flex min-h-0 flex-1 items-center justify-center gap-3 px-2 sm:px-4 lg:gap-6'>
							{peek(-1)}
							<Button size='icon-lg' variant='ghost' className={arrow} aria-label={t("recap.previous")} disabled={index === 0} onClick={() => go(-1)}>
								<ChevronLeftIcon />
							</Button>
							<div className='flex flex-col items-center gap-3'>
								<div className={cn("relative aspect-9/16 shadow-[0_24px_64px_-16px_rgb(0_0_0/0.8)]", CARD_RADIUS)} style={{ height: CARD_HEIGHT }}>
									<div key={kind} className='recap-in size-full'>
										<RecapCard recap={recap} kind={kind} service={service} profile={profile} />
									</div>
									<div className='absolute inset-x-[4%] top-[1.4%] flex gap-1' aria-hidden>
										{kinds.map((item, position) => (
											<span key={item} className='h-[3px] flex-1 overflow-hidden rounded-full bg-white/25'>
												{position < index || (position === index && last) ? (
													<span className='block h-full bg-white' />
												) : position === index ? (
													<span
														key={index}
														className='recap-progress block h-full bg-white'
														style={{ animationDuration: `${CARD_MS}ms`, animationPlayState: paused ? "paused" : "running" }}
														onAnimationEnd={() => go(1)}
													/>
												) : null}
											</span>
										))}
									</div>
									{/* left third: back, the rest: next; holding anywhere pauses */}
									<div
										className='absolute inset-0 cursor-pointer select-none'
										onPointerDown={(event) => {
											pressedAt.current = event.timeStamp;
											setHeld(true);
										}}
										onPointerLeave={() => setHeld(false)}
										onPointerUp={(event) => {
											setHeld(false);
											if (event.timeStamp - pressedAt.current < TAP_MS) {
												const box = event.currentTarget.getBoundingClientRect();
												go(event.clientX - box.left < box.width / 3 ? -1 : 1);
											}
										}}
									/>
								</div>
								<div onPointerEnter={() => setHoverActions(true)} onPointerLeave={() => setHoverActions(false)}>
									<StoryActions recap={recap} kind={kind} format={format} quality={quality} last={last} />
								</div>
							</div>
							<Button size='icon-lg' variant='ghost' className={arrow} aria-label={t("recap.next")} disabled={last} onClick={() => go(1)}>
								<ChevronRightIcon />
							</Button>
							{peek(1)}
						</div>
					</PanelBoundary>
					<p aria-live='polite' className='flex h-10 shrink-0 items-center justify-center gap-1.5 px-4 pb-2 text-center text-[0.875rem] text-white/70'>
						{paused ? (
							<>
								<PauseIcon className='size-3' aria-hidden />
								{t("recap.paused")}
							</>
						) : index === 0 ? (
							t("recap.hint")
						) : null}
					</p>
				</DialogPrimitive.Popup>
			</DialogPrimitive.Portal>
		</DialogPrimitive.Root>
	);
}

import { useRouter } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { historyNav, stepHistory } from "@/mainview/lib/history-nav";
import { isMac } from "@/mainview/lib/platform";
import { bubbleOffset, canScrollSideways, SWIPE_IDLE, SWIPE_THRESHOLD, type SwipeDirection, swipeBegan, swipeEnded, swipeWheel } from "@/mainview/lib/trackpad-swipe";
import { trpc } from "@/mainview/trpc";

/** Off-screen start, travel to the armed spot, and the most the rubber band adds past it (px from the content edge). */
const HIDDEN_X = -44;
const TRAVEL = 60;
const STRETCH = 16;

/** Timings modelled on Safari's page swipe: 1:1 while the fingers are down; on lift a ~0.3 s ease-out settle (fast start,
 * soft landing) when it goes, a slightly shorter spring back when it doesn't. */
const TRACKING = "scale 120ms ease-out, background-color 120ms ease-out, color 120ms ease-out";
const COMMIT = "translate 300ms cubic-bezier(0.2, 0.9, 0.3, 1), scale 300ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 200ms ease-out 100ms";
const SPRING_BACK = "translate 260ms cubic-bezier(0.25, 1, 0.5, 1), opacity 180ms ease-out";
const COMMIT_MS = 320;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Bubble = { commit: (direction: SwipeDirection) => void; springBack: () => void };

/** macOS two-finger swipe between pages with an edge bubble; steps when the fingers lift, like Safari.
 * Styles are set on the element directly: wheel events arrive 60-120 times a second and must not re-render React. */
export function TrackpadSwipeNav() {
	const router = useRouter();
	const bubbleRef = useRef<HTMLDivElement>(null);
	const state = useRef(SWIPE_IDLE);
	const ui = useRef<Bubble | null>(null);

	trpc.desktop.onScrollGesture.useSubscription(undefined, {
		enabled: isMac,
		onData: (gesture) => {
			if (gesture.phase === "began") {
				state.current = swipeBegan(gesture);
				return;
			}
			const direction = swipeEnded(state.current, gesture.phase === "ended");
			state.current = SWIPE_IDLE;
			if (direction) {
				ui.current?.commit(direction);
			} else {
				ui.current?.springBack();
			}
		},
	});

	useEffect(() => {
		const bubble = bubbleRef.current;
		if (!isMac || !bubble) {
			return;
		}
		let resetTimer: ReturnType<typeof setTimeout> | undefined;
		const place = (side: SwipeDirection, x: number) => {
			const back = side === "back";
			bubble.dataset.side = side;
			bubble.style.left = back ? "0px" : "";
			bubble.style.right = back ? "" : "0px";
			bubble.style.translate = `${back ? x : -x}px -50%`;
		};
		const setArmed = (armed: boolean) => {
			bubble.toggleAttribute("data-armed", armed);
			bubble.style.scale = armed ? "1.08" : "1";
		};
		const side = (): SwipeDirection => (bubble.dataset.side === "forward" ? "forward" : "back");
		const follow = (direction: SwipeDirection, raw: number, armed: boolean) => {
			clearTimeout(resetTimer);
			bubble.style.transition = TRACKING;
			place(direction, HIDDEN_X + bubbleOffset(raw, TRAVEL, STRETCH));
			setArmed(armed);
			bubble.style.opacity = String(0.35 + 0.65 * Math.min(1, raw));
		};
		const springBack = () => {
			clearTimeout(resetTimer);
			bubble.style.transition = reducedMotion() ? "opacity 150ms ease-out" : SPRING_BACK;
			place(side(), HIDDEN_X);
			setArmed(false);
			bubble.style.opacity = "0";
		};
		const commit = (direction: SwipeDirection) => {
			clearTimeout(resetTimer);
			stepHistory(router.history, direction === "forward");
			bubble.style.transition = reducedMotion() ? "opacity 150ms ease-out" : COMMIT;
			// settles slightly past the armed spot while it fades, then parks off-screen without animating
			place(direction, HIDDEN_X + TRAVEL + STRETCH / 2);
			setArmed(true);
			bubble.style.opacity = "0";
			resetTimer = setTimeout(() => {
				bubble.style.transition = "none";
				place(direction, HIDDEN_X);
				setArmed(false);
			}, COMMIT_MS);
		};
		ui.current = { commit, springBack };
		const onWheel = (event: WheelEvent) => {
			if (!state.current.active) {
				return;
			}
			const result = swipeWheel(state.current, {
				deltaX: event.deltaX,
				deltaY: event.deltaY,
				ctrlKey: event.ctrlKey,
				canScrollX: () => canScrollSideways(event.target, event.deltaX),
			});
			state.current = result.state;
			const { direction, armed } = result.view;
			const nav = historyNav(router.history);
			// nothing to go back or forward to: no bubble at all
			if (!direction || !(direction === "forward" ? nav.canForward : nav.canBack)) {
				springBack();
				return;
			}
			follow(direction, Math.abs(result.state.sum) / SWIPE_THRESHOLD, armed);
		};
		window.addEventListener("wheel", onWheel, { passive: true });
		return () => {
			clearTimeout(resetTimer);
			ui.current = null;
			window.removeEventListener("wheel", onWheel);
		};
	}, [router]);

	if (!isMac) {
		return null;
	}
	return (
		<div
			ref={bubbleRef}
			aria-hidden
			className='pointer-events-none absolute top-1/2 z-40 flex size-10 items-center justify-center rounded-full border bg-card text-foreground opacity-0 shadow-lg data-armed:bg-primary data-armed:text-primary-foreground data-[side=forward]:[&_svg]:rotate-180'
			style={{ left: 0, translate: `${HIDDEN_X}px -50%` }}>
			<ChevronLeftIcon className='size-5' />
		</div>
	);
}

/** Two-finger trackpad swipe between pages. The fingers' down/lifted state comes from macOS (scroll phases, via the
 * main process); the distance comes from the page's wheel events. It navigates only when the fingers lift, like Safari. */
export const SWIPE_THRESHOLD = 140;

export type SwipeDirection = "back" | "forward";
export type SwipeGesture = { natural: boolean; swipeEnabled: boolean };
export type SwipeState = { active: boolean; decided: boolean; sum: number; natural: boolean };
export type WheelSample = { deltaX: number; deltaY: number; ctrlKey: boolean; canScrollX: () => boolean };
export type SwipeView = { direction: SwipeDirection | null; progress: number; armed: boolean };

export const SWIPE_IDLE: SwipeState = { active: false, decided: false, sum: 0, natural: true };
const NO_VIEW: SwipeView = { direction: null, progress: 0, armed: false };

/** Fingers started scrolling: a new gesture (ignored when "Swipe between pages" is off). */
export function swipeBegan(gesture: SwipeGesture): SwipeState {
	return { active: gesture.swipeEnabled, decided: false, sum: 0, natural: gesture.natural };
}

function viewOf(state: SwipeState): SwipeView {
	if (state.sum === 0) {
		return NO_VIEW;
	}
	// natural scrolling: fingers moving right scroll content left (negative deltaX), and fingers right means back
	const direction: SwipeDirection = (state.natural ? state.sum < 0 : state.sum > 0) ? "back" : "forward";
	const progress = Math.min(1, Math.abs(state.sum) / SWIPE_THRESHOLD);
	return { direction, progress, armed: progress >= 1 };
}

/** One wheel event of the gesture. Mouse wheels never start a gesture, so they never get here as active. */
export function swipeWheel(previous: SwipeState, sample: WheelSample): { state: SwipeState; view: SwipeView } {
	if (!previous.active || (sample.deltaX === 0 && sample.deltaY === 0)) {
		return { state: previous, view: previous.active ? viewOf(previous) : NO_VIEW };
	}
	const state = { ...previous };
	// the first movement decides, like Safari: a vertical scroll, a pinch, or a sideways scroller under the pointer is a plain scroll
	if (!state.decided) {
		if (sample.ctrlKey || Math.abs(sample.deltaY) >= Math.abs(sample.deltaX) || sample.canScrollX()) {
			return { state: { ...SWIPE_IDLE }, view: NO_VIEW };
		}
		state.decided = true;
	}
	state.sum += sample.deltaX;
	return { state, view: viewOf(state) };
}

/** Fingers lifted (`ended`) or left without scrolling (`cancelled`): an armed swipe navigates, then the gesture is over. */
export function swipeEnded(state: SwipeState, lifted: boolean): SwipeDirection | null {
	const view = viewOf(state);
	return lifted && state.active && view.armed ? view.direction : null;
}

/** Bubble travel for a swipe of `raw` thresholds (0 = start, 1 = armed): 1:1 up to the threshold, then Apple's
 * rubber band (each extra pixel moves it less, never past `travel + stretch`). */
export function bubbleOffset(raw: number, travel: number, stretch: number): number {
	if (raw <= 1) {
		return travel * Math.max(0, raw);
	}
	const over = raw - 1;
	return travel + (1 - 1 / (over * 0.55 + 1)) * stretch;
}

/** Whether something under the pointer can still scroll sideways in the swipe's direction (rails, wide tables, inputs). */
export function canScrollSideways(target: EventTarget | null, deltaX: number): boolean {
	for (let node = target instanceof Element ? target : null; node; node = node.parentElement) {
		if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
			return true;
		}
		if (node.scrollWidth <= node.clientWidth + 1) {
			continue;
		}
		const overflowX = getComputedStyle(node).overflowX;
		if (overflowX !== "auto" && overflowX !== "scroll" && overflowX !== "overlay") {
			continue;
		}
		if (deltaX < 0 ? node.scrollLeft > 0 : node.scrollLeft + node.clientWidth < node.scrollWidth - 1) {
			return true;
		}
	}
	return false;
}

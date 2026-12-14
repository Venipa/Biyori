import { describe, expect, test } from "bun:test";
import { bubbleOffset, SWIPE_IDLE, SWIPE_THRESHOLD, type SwipeState, swipeBegan, swipeEnded, swipeWheel, type WheelSample } from "./trackpad-swipe";

const wheel = (deltaX: number, extra: Partial<WheelSample> = {}): WheelSample => ({ deltaX, deltaY: 0, ctrlKey: false, canScrollX: () => false, ...extra });
const began = (natural = true, swipeEnabled = true) => swipeBegan({ natural, swipeEnabled });

function drag(start: SwipeState, deltas: number[], extra: (index: number) => Partial<WheelSample> = () => ({})) {
	let state = start;
	let view = swipeWheel(state, wheel(0)).view;
	deltas.forEach((deltaX, index) => {
		({ state, view } = swipeWheel(state, wheel(deltaX, extra(index))));
	});
	return { state, view };
}

const steady = (perEvent: number, count = 12) => Array.from({ length: count }, () => perEvent);

describe("trackpad history swipe", () => {
	test("never navigates while the fingers are down, however far or slow", () => {
		const { state, view } = drag(began(), [...steady(-20, 10), ...steady(-1, 30)]);
		expect(view).toMatchObject({ direction: "back", armed: true, progress: 1 });
		// still armed, nothing navigated yet: only the lift does that
		expect(state.active).toBe(true);
	});

	test("lifting past the threshold navigates once", () => {
		expect(swipeEnded(drag(began(), steady(-20)).state, true)).toBe("back");
		expect(swipeEnded(drag(began(), steady(20)).state, true)).toBe("forward");
	});

	test("lifting before the threshold, or after dragging back under it, does nothing", () => {
		expect(swipeEnded(drag(began(), steady(-20, Math.floor((SWIPE_THRESHOLD - 1) / 20))).state, true)).toBeNull();
		expect(swipeEnded(drag(began(), [...steady(-20, 10), ...steady(15, 6)]).state, true)).toBeNull();
	});

	test("a cancelled gesture never navigates", () => {
		expect(swipeEnded(drag(began(), steady(-20)).state, false)).toBeNull();
	});

	test("natural scrolling off flips the direction", () => {
		expect(swipeEnded(drag(began(false), steady(20)).state, true)).toBe("back");
	});

	test("without a began phase (mouse wheel, momentum after the lift) nothing counts", () => {
		expect(drag(SWIPE_IDLE, steady(-20)).view.direction).toBeNull();
		expect(swipeEnded(drag(SWIPE_IDLE, steady(-20)).state, true)).toBeNull();
	});

	test("Swipe between pages turned off in System Settings disables it", () => {
		expect(swipeEnded(drag(began(true, false), steady(-20)).state, true)).toBeNull();
	});

	test("the first movement decides: vertical, pinch or a sideways scroller makes it a plain scroll", () => {
		expect(swipeEnded(drag(began(), steady(-20), (i) => (i === 0 ? { deltaY: 30 } : {})).state, true)).toBeNull();
		expect(swipeEnded(drag(began(), steady(-20), (i) => (i === 0 ? { ctrlKey: true } : {})).state, true)).toBeNull();
		expect(swipeEnded(drag(began(), steady(-20), (i) => ({ canScrollX: () => i === 0 })).state, true)).toBeNull();
		// later vertical wobble doesn't stop a swipe that started sideways
		expect(swipeEnded(drag(began(), steady(-20), (i) => (i > 2 ? { deltaY: 30 } : {})).state, true)).toBe("back");
	});

	test("the bubble tracks 1:1 to the threshold, then rubber-bands and never passes the stretch", () => {
		expect(bubbleOffset(0.5, 60, 16)).toBe(30);
		expect(bubbleOffset(1, 60, 16)).toBe(60);
		const a = bubbleOffset(1.5, 60, 16) - 60;
		const b = bubbleOffset(2, 60, 16) - bubbleOffset(1.5, 60, 16);
		expect(a).toBeGreaterThan(b);
		expect(bubbleOffset(50, 60, 16)).toBeLessThan(76);
		expect(bubbleOffset(-1, 60, 16)).toBe(0);
	});

	test("the sideways-scroll check runs once per gesture", () => {
		let checks = 0;
		const canScrollX = () => {
			checks++;
			return false;
		};
		drag(began(), steady(-20), () => ({ canScrollX }));
		expect(checks).toBe(1);
	});
});

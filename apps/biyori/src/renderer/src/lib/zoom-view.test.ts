import { describe, expect, test } from "bun:test";
import { panView, ZOOM_RESET, zoomView } from "./zoom-view";

const small = { width: 100, height: 150, viewWidth: 1000, viewHeight: 800 };

describe("zoom view", () => {
	test("zooming at the centre keeps it centred", () => {
		expect(zoomView(ZOOM_RESET, 2, 0, 0, small)).toEqual({ scale: 2, x: 0, y: 0 });
	});

	test("the point under the cursor stays put", () => {
		const view = zoomView(ZOOM_RESET, 2, 20, 0, small);
		expect(view.x + 20 * view.scale).toBe(20);
	});

	test("clamps scale between 1 and 5 and resets at 1", () => {
		expect(zoomView(ZOOM_RESET, 0.5, 30, 30, small)).toEqual(ZOOM_RESET);
		expect(zoomView({ scale: 4, x: 0, y: 0 }, 10, 0, 0, small).scale).toBe(5);
		expect(zoomView({ scale: 2, x: 40, y: 0 }, 0.4, 0, 0, small)).toEqual(ZOOM_RESET);
	});

	test("image smaller than the viewport stays fully inside it", () => {
		// 200 x 300 in 1000 x 800: 400 and 250 of room each side
		expect(panView({ scale: 2, x: 0, y: 0 }, 9999, -9999, small)).toEqual({ scale: 2, x: 400, y: -250 });
	});

	test("image bigger than the viewport pans to the viewport edges", () => {
		// 5 x 400 = 2000 wide in a 1000 viewport: 500 each side; 5 x 600 = 3000 tall in 800: 1100 each side
		expect(panView({ scale: 5, x: 0, y: 0 }, 9999, -9999, { width: 400, height: 600, viewWidth: 1000, viewHeight: 800 })).toEqual({ scale: 5, x: 500, y: -1100 });
	});
});

import { expect, test } from "bun:test";
import { askUnsaved, onAskUnsaved, setUnsaved, setWindowFrozen, unsavedAnswered } from "./unsaved";

test("quitting waits for an answer only while something is unsaved and a window can ask", () => {
	let quits = 0;
	let asked = 0;
	const quit = () => {
		if (!askUnsaved(quit)) {
			quits++;
		}
	};
	setUnsaved(true);
	quit();
	expect(quits).toBe(1); // no window listens: never stuck

	const stop = onAskUnsaved(() => asked++);
	quit();
	quit(); // the user stays, then quits again: asks again
	expect([quits, asked]).toEqual([1, 2]);

	setWindowFrozen(true);
	quit();
	expect([quits, asked]).toEqual([2, 2]); // a frozen window cannot ask
	setWindowFrozen(false);
	quit();
	expect([quits, asked]).toEqual([2, 3]); // back again: still unsaved, asks

	unsavedAnswered();
	expect([quits, asked]).toEqual([3, 3]);
	unsavedAnswered();
	expect(quits).toBe(3);
	stop();
});

import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { PollTaskTracker } from "./pollTaskTracker";

describe("PollTaskTracker", () => {
	it("waits until all tracked tasks have settled", async () => {
		const tracker = new PollTaskTracker();
		let finish!: () => void;
		void tracker.track(
			new Promise<void>(resolve => {
				finish = resolve;
			}),
		);
		let completed = false;
		const waiting = tracker.waitForAll().then(() => {
			completed = true;
		});
		await Promise.resolve();
		assert.equal(completed, false);
		finish();
		await waiting;
		assert.equal(completed, true);
	});

	it("also waits for tasks registered while an earlier task settles", async () => {
		const tracker = new PollTaskTracker();
		let finishFirst!: () => void;
		let finishSecond!: () => void;
		void tracker.track(
			new Promise<void>(resolve => {
				finishFirst = resolve;
			}),
		);
		let completed = false;
		const waiting = tracker.waitForAll().then(() => {
			completed = true;
		});
		finishFirst();
		void tracker.track(
			new Promise<void>(resolve => {
				finishSecond = resolve;
			}),
		);
		await Promise.resolve();
		assert.equal(completed, false);
		finishSecond();
		await waiting;
		assert.equal(completed, true);
	});

	it("removes rejected tasks after they settle", async () => {
		const tracker = new PollTaskTracker();
		void tracker.track(Promise.reject(new Error("expected")));
		await assert.doesNotReject(tracker.waitForAll());
	});
});

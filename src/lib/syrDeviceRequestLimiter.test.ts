import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { SyrDeviceRequestLimiter } from "./syrDeviceRequestLimiter";

describe("SyrDeviceRequestLimiter", () => {
	it("never runs more operations concurrently than configured", async () => {
		const limiter = new SyrDeviceRequestLimiter(2);
		let active = 0;
		let maximumActive = 0;

		await Promise.all(
			Array.from({ length: 8 }, () =>
				limiter.runExclusive(async () => {
					active++;
					maximumActive = Math.max(maximumActive, active);
					await new Promise(resolve => setTimeout(resolve, 5));
					active--;
				}),
			),
		);

		assert.equal(maximumActive, 2);
	});

	it("cancels a queued operation when its signal is aborted", async () => {
		const limiter = new SyrDeviceRequestLimiter(1);
		let releaseFirst!: () => void;
		const first = limiter.runExclusive(
			() =>
				new Promise<void>(resolve => {
					releaseFirst = resolve;
				}),
		);
		const controller = new AbortController();
		const second = limiter.runExclusive(() => Promise.resolve(undefined), controller.signal);

		controller.abort();
		await assert.rejects(second, { name: "AbortError" });
		releaseFirst();
		await first;
	});

	it("rejects an invalid concurrency limit", () => {
		assert.throws(() => new SyrDeviceRequestLimiter(0), RangeError);
		assert.throws(() => new SyrDeviceRequestLimiter(1.5), RangeError);
	});
});

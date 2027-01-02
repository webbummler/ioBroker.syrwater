import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { SyrDeviceIdentityRegistry } from "./lib/deviceIdentityRegistry";
import { PollTaskTracker } from "./lib/pollTaskTracker";
import { SyrDeviceRequestLimiter } from "./lib/syrDeviceRequestLimiter";

describe("SYR runtime foundation", () => {
	it("rejects a second host attempting to claim an existing serial number", () => {
		const registry = new SyrDeviceIdentityRegistry();
		assert.equal(registry.register("syr-one.local", "SRN-001").accepted, true);
		assert.equal(registry.register("syr-two.local", "SRN-001").accepted, false);
	});

	it("waits for tracked polls to settle before shutdown continues", async () => {
		const tracker = new PollTaskTracker();
		let finish!: () => void;
		void tracker.track(
			new Promise<void>(resolve => {
				finish = resolve;
			}),
		);
		let shutdownReady = false;
		const shutdown = tracker.waitForAll().then(() => {
			shutdownReady = true;
		});
		await Promise.resolve();
		assert.equal(shutdownReady, false);
		finish();
		await shutdown;
		assert.equal(shutdownReady, true);
	});

	it("serializes request admission at the configured global limit", async () => {
		const limiter = new SyrDeviceRequestLimiter(1);
		let active = 0;
		const operation = (): Promise<void> =>
			limiter.runExclusive(async () => {
				active++;
				await new Promise(resolve => setTimeout(resolve, 1));
				active--;
			});
		await Promise.all([operation(), operation(), operation()]);
		assert.equal(active, 0);
	});
});

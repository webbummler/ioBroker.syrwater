import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { SyrDeviceIdentityRegistry } from "./deviceIdentityRegistry";

describe("SyrDeviceIdentityRegistry", () => {
	it("allows one host to register and refresh its own serial number", () => {
		const registry = new SyrDeviceIdentityRegistry();
		assert.deepEqual(registry.register("SYR-ONE.local", "SRN_1"), { accepted: true });
		assert.deepEqual(registry.register("syr-one.LOCAL", "SRN_2", "SRN_1"), { accepted: true });
		assert.deepEqual(registry.register("syr-one.local", "SRN_1"), { accepted: true });
	});

	it("rejects a serial number already owned by another configured host", () => {
		const registry = new SyrDeviceIdentityRegistry();
		registry.register("syr-one.local", "SRN_1");
		assert.deepEqual(registry.register("syr-two.local", "SRN_1"), {
			accepted: false,
			ownerHost: "syr-one.local",
		});
	});

	it("does not release the previous identity when a new identity conflicts", () => {
		const registry = new SyrDeviceIdentityRegistry();
		registry.register("syr-one.local", "SRN_1");
		registry.register("syr-two.local", "SRN_2");
		assert.deepEqual(registry.register("syr-one.local", "SRN_2", "SRN_1"), {
			accepted: false,
			ownerHost: "syr-two.local",
		});
		assert.deepEqual(registry.register("syr-three.local", "SRN_1"), {
			accepted: false,
			ownerHost: "syr-one.local",
		});
	});
});

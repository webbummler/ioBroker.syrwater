import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { createDeviceUnreachableStateObject } from "./deviceStatus";

describe("deviceStatus", () => {
	it("defines info.unreachable as a read-only unreachable indicator", () => {
		assert.deepEqual(createDeviceUnreachableStateObject(), {
			type: "state",
			common: {
				name: "Device unreachable",
				type: "boolean",
				role: "indicator.maintenance.unreach",
				read: true,
				write: false,
			},
			native: {},
		});
	});
});

import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { reconcileObjectMetadata } from "./objectMetadata";

describe("reconcileObjectMetadata", () => {
	it("updates managed fields and preserves custom and unrelated metadata", () => {
		const result = reconcileObjectMetadata(
			{ name: "Old name", role: "value", custom: { enabled: true }, description: "user note" },
			{ host: "old.local", userData: "keep" },
			{ name: "New name", role: "indicator.maintenance.unreach" },
			{ host: "new.local", model: "trioDfrLs" },
			["name", "role"],
			["host", "model"],
		);

		assert.equal(result.changed, true);
		assert.deepEqual(result.common, {
			name: "New name",
			role: "indicator.maintenance.unreach",
			custom: { enabled: true },
			description: "user note",
		});
		assert.deepEqual(result.native, { host: "new.local", userData: "keep", model: "trioDfrLs" });
	});

	it("removes obsolete managed fields but leaves non-managed fields intact", () => {
		const result = reconcileObjectMetadata(
			{ name: "Device", obsoleteAdapterField: true, custom: "keep" },
			{ obsoleteAdapterField: true, userData: 42 },
			{ name: "Device" },
			{},
			["name", "obsoleteAdapterField"],
			["obsoleteAdapterField"],
		);

		assert.equal(result.changed, true);
		assert.deepEqual(result.common, { name: "Device", custom: "keep" });
		assert.deepEqual(result.native, { userData: 42 });
	});

	it("does not request a write when managed metadata is already synchronized", () => {
		const result = reconcileObjectMetadata(
			{ name: "Device", role: "text" },
			{ host: "syr.local" },
			{ name: "Device", role: "text" },
			{ host: "syr.local" },
			["name", "role"],
			["host"],
		);
		assert.equal(result.changed, false);
	});
});

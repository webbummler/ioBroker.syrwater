import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { DEFAULT_API_REQUEST_INTERVAL_MS, validateSyrAdapterConfig } from "./deviceConfiguration";

describe("deviceConfiguration", () => {
	it("uses a two-second default API request interval", () => {
		assert.equal(DEFAULT_API_REQUEST_INTERVAL_MS, 2_000);
	});

	it("accepts an empty device list and valid global settings", () => {
		assert.deepEqual(
			validateSyrAdapterConfig({
				devices: [],
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
	});

	it("accepts a configured TRIO DFR LS with an IPv4 address", () => {
		assert.deepEqual(
			validateSyrAdapterConfig({
				devices: [{ name: "House", ip: "192.0.2.10", model: "trioDfrLs" }],
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
	});

	it("accepts IPv6 addresses", () => {
		assert.deepEqual(
			validateSyrAdapterConfig({
				devices: [{ name: "House", ip: "2001:db8::10", model: "trioDfrLs" }],
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
	});

	it("rejects invalid and duplicate IP addresses", () => {
		const errors = validateSyrAdapterConfig({
			devices: [
				{ ip: "not-an-ip", model: "trioDfrLs" },
				{ ip: "192.0.2.10", model: "trioDfrLs" },
				{ ip: "192.0.2.10", model: "trioDfrLs" },
			],
			apiTimeout: 5,
			pollInterval: 60,
		});
		assert.ok(errors.some(error => error.includes("valid IPv4 or IPv6")));
		assert.ok(errors.some(error => error.includes("configured more than once")));
	});

	it("rejects unknown models and invalid numeric settings", () => {
		const errors = validateSyrAdapterConfig({
			devices: [{ ip: "192.0.2.10", model: "unknown" }],
			apiTimeout: 0,
			pollInterval: 9,
		});
		assert.ok(errors.some(error => error.includes("supported SYR model")));
		assert.ok(errors.some(error => error.includes("HTTP timeout")));
		assert.ok(errors.some(error => error.includes("Polling interval")));
	});

	it("rejects non-object configuration and non-array device lists", () => {
		assert.ok(validateSyrAdapterConfig(null).length > 0);
		assert.ok(validateSyrAdapterConfig({ devices: {}, apiTimeout: 5, pollInterval: 60 }).length > 0);
	});
});

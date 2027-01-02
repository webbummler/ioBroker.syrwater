import assert from "node:assert/strict";
import { describe, it } from "mocha";
import adminConfig from "../../admin/jsonConfig.json";
import {
	MAX_SYR_DEVICES,
	DEFAULT_API_REQUEST_INTERVAL_MS,
	DEFAULT_API_REQUEST_INTERVAL_SECONDS,
	SYR_DEVICE_HOST_REGEX,
	validateSyrAdapterConfig,
} from "./deviceConfiguration";

describe("deviceConfiguration", () => {
	it("uses a two-second default API request interval", () => {
		assert.equal(DEFAULT_API_REQUEST_INTERVAL_SECONDS, 2);
		assert.equal(DEFAULT_API_REQUEST_INTERVAL_MS, 2_000);
	});

	it("defines the per-device API request interval in Admin with a two-second default", () => {
		const requestIntervalSetting = (
			adminConfig.items.devices.items as {
				attr: string;
				type?: string;
				default?: number;
				min?: number;
				max?: number;
				validator?: string;
			}[]
		).find(item => item.attr === "minimumRequestInterval");
		assert.ok(requestIntervalSetting);
		assert.equal(requestIntervalSetting.type, "number");
		assert.equal(requestIntervalSetting.default, 2);
		assert.equal(requestIntervalSetting.min, 1);
		assert.equal(requestIntervalSetting.max, 60);
		assert.ok(requestIntervalSetting.validator?.includes("data.minimumRequestInterval === undefined"));
	});

	it("leaves the model selection empty until the user chooses a model", () => {
		const modelSetting = (adminConfig.items.devices.items as { attr: string; default?: string }[]).find(
			item => item.attr === "model",
		);
		const keepOnlineSetting = (
			adminConfig.items.devices.items as { attr: string; default?: boolean; type?: string }[]
		).find(item => item.attr === "keepOnline");
		assert.ok(modelSetting);
		assert.equal(modelSetting.default, "");
		assert.equal(keepOnlineSetting?.type, "checkbox");
		assert.equal(keepOnlineSetting.default, false);
	});

	it("keeps the Admin host validator aligned with runtime validation", () => {
		const hostSetting = (adminConfig.items.devices.items as { attr: string; validator: string }[]).find(
			item => item.attr === "host",
		);
		assert.equal(
			hostSetting?.validator,
			`!!data.host && (typeof data.host === 'string') && ${SYR_DEVICE_HOST_REGEX.toString()}.test(data.host.trim())`,
		);
	});

	it("limits the configured device count to 84", () => {
		const devices = Array.from({ length: MAX_SYR_DEVICES + 1 }, (_, index) => ({
			host: `syr-${index}.local`,
			model: "trioDfrLs",
		}));
		const errors = validateSyrAdapterConfig({
			devices,
			apiTimeout: 5,
			pollInterval: 60,
		});
		assert.ok(errors.some(error => error.includes(`maximum of ${MAX_SYR_DEVICES} SYR devices`)));

		assert.deepEqual(
			validateSyrAdapterConfig({
				devices: devices.slice(0, MAX_SYR_DEVICES),
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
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
				devices: [{ name: "House", host: "192.0.2.10", model: "trioDfrLs" }],
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
	});

	it("accepts an optional per-device keep-online setting", () => {
		assert.deepEqual(
			validateSyrAdapterConfig({
				devices: [{ host: "192.0.2.10", model: "safeFloorConnect", keepOnline: true }],
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
		const errors = validateSyrAdapterConfig({
			devices: [{ host: "192.0.2.10", model: "safeFloorConnect", keepOnline: "yes" }],
			apiTimeout: 5,
			pollInterval: 60,
		});
		assert.ok(errors.some(error => error.includes("keep online")));
	});

	it("accepts hostnames", () => {
		assert.deepEqual(
			validateSyrAdapterConfig({
				devices: [{ name: "House", host: "syr-device.local", model: "trioDfrLs" }],
				apiTimeout: 5,
				pollInterval: 60,
			}),
			[],
		);
		assert.equal(SYR_DEVICE_HOST_REGEX.test("gateway01"), true);
	});

	it("rejects IPv6 addresses, URLs and invalid host strings", () => {
		for (const host of [
			"2001:db8::10",
			"http://syr-device.local",
			"syr-device.local/path",
			"-invalid.local",
			"invalid.local-",
		]) {
			assert.equal(SYR_DEVICE_HOST_REGEX.test(host), false, `${host} should be rejected.`);
		}
		const errors = validateSyrAdapterConfig({
			devices: [{ host: "2001:db8::10", model: "trioDfrLs" }],
			apiTimeout: 5,
			pollInterval: 60,
		});
		assert.ok(errors.some(error => error.includes("valid IPv4 address or hostname")));
	});

	it("rejects invalid and duplicate hosts case-insensitively", () => {
		const errors = validateSyrAdapterConfig({
			devices: [
				{ host: "invalid host", model: "trioDfrLs" },
				{ host: "SYR-DEVICE.local", model: "trioDfrLs" },
				{ host: "syr-device.LOCAL", model: "trioDfrLs" },
			],
			apiTimeout: 5,
			pollInterval: 60,
		});
		assert.ok(errors.some(error => error.includes("valid IPv4 address or hostname")));
		assert.ok(errors.some(error => error.includes("configured more than once")));
	});

	it("rejects unknown models and invalid numeric settings", () => {
		const errors = validateSyrAdapterConfig({
			devices: [{ host: "192.0.2.10", model: "unknown", minimumRequestInterval: 0 }],
			apiTimeout: 0,
			pollInterval: 9,
		});
		assert.ok(errors.some(error => error.includes("supported SYR model")));
		assert.ok(errors.some(error => error.includes("HTTP timeout")));
		assert.ok(errors.some(error => error.includes("Polling interval")));
		assert.ok(errors.some(error => error.includes("minimum API request interval")));
	});

	it("rejects non-object configuration and non-array device lists", () => {
		assert.ok(validateSyrAdapterConfig(null).length > 0);
		assert.ok(validateSyrAdapterConfig({ devices: {}, apiTimeout: 5, pollInterval: 60 }).length > 0);
	});
});

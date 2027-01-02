import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { getAbortError, isValidDeviceHost, isValidNumber, sanitizeLogMessage } from "./utils";

describe("sanitizeLogMessage", () => {
	it("replaces control characters and line separators", () => {
		assert.equal(sanitizeLogMessage("first\r\nsecond\u0085third\u2028fourth"), "first second third fourth");
	});

	it("limits the output length without splitting Unicode characters", () => {
		assert.equal(sanitizeLogMessage("A😀BC", 2), "A😀…");
	});
});

describe("isValidNumber", () => {
	it("accepts finite numbers within optional inclusive bounds", () => {
		assert.equal(isValidNumber(5), true);
		assert.equal(isValidNumber(5, { min: 1, max: 5 }), true);
		assert.equal(isValidNumber(1, { min: 1, max: 5 }), true);
		assert.equal(isValidNumber(1.5, { min: 1, max: 2 }), true);
	});

	it("rejects non-numbers, non-finite numbers and values outside the bounds", () => {
		for (const value of [NaN, Infinity, -Infinity, "5", null, undefined]) {
			assert.equal(isValidNumber(value), false);
		}
		assert.equal(isValidNumber(0, { min: 1 }), false);
		assert.equal(isValidNumber(6, { max: 5 }), false);
	});

	it("optionally requires integer values", () => {
		assert.equal(isValidNumber(2, { integer: true }), true);
		assert.equal(isValidNumber(2.5, { integer: true }), false);
	});
});

describe("isValidDeviceHost", () => {
	it("accepts IPv4 addresses and hostnames without a port", () => {
		assert.equal(isValidDeviceHost("192.0.2.10"), true);
		assert.equal(isValidDeviceHost("syr-device.local"), true);
		assert.equal(isValidDeviceHost("gateway01"), true);
	});

	it("rejects ports and URL components because SYR uses a fixed API port", () => {
		for (const value of [
			"192.0.2.10:5333",
			"syr-device.local:5333",
			"http://syr-device.local",
			"syr-device.local/path",
			"user@syr-device.local",
			"2001:db8::10",
			"",
			"invalid host",
		]) {
			assert.equal(isValidDeviceHost(value), false, `${value} should be rejected.`);
		}
	});
});

describe("getAbortError", () => {
	it("preserves Error abort reasons and normalizes arbitrary reasons", () => {
		const original = new Error("cancelled");
		const errorController = new AbortController();
		errorController.abort(original);
		assert.equal(getAbortError(errorController.signal), original);

		const reasonController = new AbortController();
		reasonController.abort("cancelled");
		const abortError = getAbortError(reasonController.signal);
		assert.ok(abortError instanceof Error);
		assert.equal(abortError.name, "AbortError");
		assert.equal(abortError.message, "The operation was aborted.");
	});
});

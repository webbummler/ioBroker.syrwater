import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { SyrDeviceApiClient } from "./syrDeviceApiClient";

describe("SyrDeviceApiClient", () => {
	it("reads /trio/get/all and extracts SRN and VER", async () => {
		let requestedUrl = "";
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: input => {
				requestedUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
				return Promise.resolve(
					new Response(JSON.stringify({ getSRN: "123456789", getVER: "134", getFSL: null })),
				);
			},
		});
		const result = await client.getAll();
		assert.equal(requestedUrl, "http://192.0.2.10:5333/trio/get/all");
		assert.equal(result.serialNumber, "123456789");
		assert.equal(result.firmwareVersion, "134");
		assert.equal(result.payload.getFSL, null);
	});

	it("uses a hostname in the request URL", async () => {
		let requestedUrl = "";
		const client = new SyrDeviceApiClient({
			host: "syr-device.local",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: input => {
				requestedUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
				return Promise.resolve(new Response(JSON.stringify({ getSRN: "123", getVER: "134" })));
			},
		});
		await client.getAll();
		assert.equal(requestedUrl, "http://syr-device.local:5333/trio/get/all");
	});

	it("rejects non-success HTTP status codes", async () => {
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: () => Promise.resolve(new Response(null, { status: 503 })),
		});
		await assert.rejects(client.getAll(), /HTTP status 503/);
	});

	it("rejects a response without a serial number", async () => {
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: () => Promise.resolve(new Response(JSON.stringify({ getVER: "134" }))),
		});
		await assert.rejects(client.getAll(), /getSRN/);
	});

	it("reserves the configured interval between queued request starts", async () => {
		let now = 0;
		const starts: number[] = [];
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 2_000,
			now: () => now,
			wait: milliseconds => {
				now += milliseconds;
				return Promise.resolve();
			},
			fetchImplementation: () => {
				starts.push(now);
				return Promise.resolve(new Response(JSON.stringify({ getSRN: "123", getVER: "134" })));
			},
		});
		await Promise.all([client.getAll(), client.getAll()]);
		assert.deepEqual(starts, [0, 2_000]);
	});

	it("does not add an extra wait when the request itself takes longer than the interval", async () => {
		let now = 0;
		let waitCalls = 0;
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 2_000,
			now: () => now,
			wait: milliseconds => {
				waitCalls++;
				now += milliseconds;
				return Promise.resolve();
			},
			fetchImplementation: () => {
				now += 2_500;
				return Promise.resolve(new Response(JSON.stringify({ getSRN: "123", getVER: "134" })));
			},
		});
		await client.getAll();
		assert.equal(waitCalls, 0);
	});
});

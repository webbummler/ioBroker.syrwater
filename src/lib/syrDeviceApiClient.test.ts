import assert from "node:assert/strict";
import { describe, it } from "mocha";
import { SyrDeviceApiClient } from "./syrDeviceApiClient";
import { SyrDeviceRequestLimiter } from "./syrDeviceRequestLimiter";

function getRequestedUrl(input: string | URL | { readonly url: string }): string {
	return typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
}

describe("SyrDeviceApiClient", () => {
	it("limits concurrent API requests across different device clients", async () => {
		const limiter = new SyrDeviceRequestLimiter(2);
		let active = 0;
		let maximumActive = 0;
		const createClient = (host: string): SyrDeviceApiClient =>
			new SyrDeviceApiClient({
				host,
				apiPath: "trio",
				timeoutMs: 5_000,
				minimumRequestIntervalMs: 0,
				requestLimiter: limiter,
				fetchImplementation: async () => {
					active++;
					maximumActive = Math.max(maximumActive, active);
					await new Promise(resolve => setTimeout(resolve, 5));
					active--;
					return new Response(JSON.stringify({ getSRN: host, getVER: "1" }));
				},
			});
		const clients = Array.from({ length: 6 }, (_, index) => createClient(`syr-${index}.local`));
		await Promise.all(clients.map(client => client.getAll()));
		assert.equal(maximumActive, 2);
	});

	it("reads /trio/get/all and extracts SRN and VER", async () => {
		let requestedUrl = "";
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: input => {
				requestedUrl = getRequestedUrl(input);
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

	it("uses the shared /get/all endpoint for every configured API path", async () => {
		for (const apiPath of ["trio", "neosoft", "safe-tec", "floorsensor"]) {
			let requestedUrl = "";
			const client = new SyrDeviceApiClient({
				host: "syr-device.local",
				apiPath,
				timeoutMs: 5_000,
				minimumRequestIntervalMs: 0,
				fetchImplementation: input => {
					requestedUrl = getRequestedUrl(input);
					return Promise.resolve(new Response(JSON.stringify({ SRN: "123456789", VER: "1.2" })));
				},
			});
			const result = await client.getAll();
			assert.equal(requestedUrl, `http://syr-device.local:5333/${apiPath}/get/all`);
			assert.equal(result.serialNumber, "123456789");
			assert.equal(result.firmwareVersion, "1.2");
		}
	});

	it("sets ADM/(2)f, reads the device and optionally sends it to sleep", async () => {
		const requestedUrls: string[] = [];
		const responses = [
			new Response(JSON.stringify({ "setADM(2)f": "FACTORY" })),
			new Response(JSON.stringify({ getSRN: "123456789", getVER: "134" })),
			new Response(JSON.stringify({ SLP: "OK" })),
		];
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "safe-tec",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: input => {
				requestedUrls.push(getRequestedUrl(input));
				const response = responses.shift();
				if (!response) {
					throw new Error("Unexpected request.");
				}
				return Promise.resolve(response);
			},
		});

		assert.equal(await client.setAdmMode(), true);
		const result = await client.getAll();
		await client.setSleepMode();

		assert.equal(result.serialNumber, "123456789");
		assert.deepEqual(requestedUrls, [
			"http://192.0.2.10:5333/safe-tec/set/ADM/(2)f",
			"http://192.0.2.10:5333/safe-tec/get/all",
			"http://192.0.2.10:5333/safe-tec/set/SLP",
		]);
	});

	it("accepts the SafeFloor response key without the set prefix", async () => {
		let requestedUrl = "";
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "floorsensor",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: input => {
				requestedUrl = getRequestedUrl(input);
				return Promise.resolve(new Response(JSON.stringify({ "ADM(2)f": "FACTORY" })));
			},
		});
		assert.equal(await client.setAdmMode(), true);
		assert.equal(requestedUrl, "http://192.0.2.10:5333/floorsensor/set/ADM/(2)f");
	});

	it("treats an HTTP 404 from the optional ADM endpoint as not required", async () => {
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "safe-tec",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: () => Promise.resolve(new Response(null, { status: 404 })),
		});
		assert.equal(await client.setAdmMode(), false);
	});

	it("treats an NSC response from the optional ADM endpoint as not required", async () => {
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "neosoft",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: () => Promise.resolve(new Response(JSON.stringify({ "setADM(2)f": "ERROR: NSC" }))),
		});
		assert.equal(await client.setAdmMode(), false);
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
		await assert.rejects(client.getAll(), /serial number/);
	});

	it("aborts an in-flight request when the client is stopped", async () => {
		let requestSignal: AbortSignal | null | undefined;
		let requestStarted!: () => void;
		const started = new Promise<void>(resolve => {
			requestStarted = resolve;
		});
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			fetchImplementation: (_input, init) => {
				requestSignal = init?.signal;
				requestStarted();
				return new Promise<Response>((_resolve, reject) => {
					requestSignal?.addEventListener("abort", () => reject(new Error("Request aborted.")), {
						once: true,
					});
				});
			},
		});
		const request = client.getAll();
		await started;
		client.abort();
		await assert.rejects(request);
		assert.equal(requestSignal?.aborted, true);
	});

	it("cancels the per-device interval wait during shutdown", async () => {
		let waitSignal: AbortSignal | undefined;
		let waitStarted!: () => void;
		const started = new Promise<void>(resolve => {
			waitStarted = resolve;
		});
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 10_000,
			wait: (_milliseconds, signal) => {
				waitSignal = signal;
				waitStarted();
				return new Promise<void>((_resolve, reject) => {
					signal.addEventListener("abort", () => reject(new Error("Wait aborted.")), { once: true });
				});
			},
			fetchImplementation: () => Promise.resolve(new Response(JSON.stringify({ getSRN: "123", getVER: "134" }))),
		});
		const request = client.getAll();
		await started;
		client.abort();
		await assert.rejects(request);
		assert.equal(waitSignal?.aborted, true);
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

	it("measures the minimum interval from the actual request start after global queueing", async () => {
		let now = 0;
		const startTimes: number[] = [];
		const limiter = new SyrDeviceRequestLimiter(1);
		let finishFirst!: () => void;
		let notifyFirstStarted!: () => void;
		const firstStarted = new Promise<void>(resolve => {
			notifyFirstStarted = resolve;
		});
		const firstClient = new SyrDeviceApiClient({
			host: "192.0.2.1",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 0,
			requestLimiter: limiter,
			fetchImplementation: () => {
				notifyFirstStarted();
				return new Promise<Response>(resolve => {
					finishFirst = () => {
						now += 5_000;
						resolve(new Response(JSON.stringify({ getSRN: "first", getVER: "1" })));
					};
				});
			},
		});
		const secondClient = new SyrDeviceApiClient({
			host: "192.0.2.2",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 2_000,
			now: () => now,
			requestLimiter: limiter,
			wait: milliseconds => {
				now += milliseconds;
				return Promise.resolve();
			},
			fetchImplementation: () => {
				startTimes.push(now);
				return Promise.resolve(new Response(JSON.stringify({ getSRN: "second", getVER: "1" })));
			},
		});
		const blockingRequest = firstClient.getAll();
		await firstStarted;
		const firstDeviceRequest = secondClient.getAll();
		const secondDeviceRequest = secondClient.getAll();
		await new Promise<void>(resolve => setImmediate(resolve));
		finishFirst();
		await Promise.all([blockingRequest, firstDeviceRequest, secondDeviceRequest]);
		assert.deepEqual(startTimes, [5_000, 7_000]);
	});

	it("uses a device-specific request interval", async () => {
		let now = 0;
		const starts: number[] = [];
		const client = new SyrDeviceApiClient({
			host: "192.0.2.10",
			apiPath: "trio",
			timeoutMs: 5_000,
			minimumRequestIntervalMs: 5_000,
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
		assert.deepEqual(starts, [0, 5_000]);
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

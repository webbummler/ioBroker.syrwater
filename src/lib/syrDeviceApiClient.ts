import { SYR_API_PORT } from "./deviceCapabilities";
import { DEFAULT_API_REQUEST_INTERVAL_MS } from "./deviceConfiguration";
import type { SyrDeviceRequestLimiter } from "./syrDeviceRequestLimiter";
import { getAbortError } from "./utils";

/** Parsed identity and original payload returned by the SYR /get/all endpoint. */
export interface SyrDeviceReadResult {
	/** Serial number reported by the device. */
	readonly serialNumber: string;
	/** Firmware version reported by the device, when present. */
	readonly firmwareVersion: string | null;
	/** Original response payload. Callers must not log it because it may contain sensitive fields. */
	readonly payload: Readonly<Record<string, unknown>>;
}

/** Options required to create one API client for one physical SYR device. */
export interface SyrDeviceApiClientOptions {
	/** Device IPv4 address or hostname. */
	readonly host: string;
	/** API path segment from the selected model profile. */
	readonly apiPath: string;
	/** HTTP timeout in milliseconds. */
	readonly timeoutMs: number;
	/** Minimum interval between request start times, in milliseconds. */
	readonly minimumRequestIntervalMs?: number;
	/** HTTP implementation, injectable for unit tests. */
	readonly fetchImplementation?: typeof fetch;
	/** Delay implementation, normally backed by the adapter's timer API. */
	readonly wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
	/** Monotonic time source, injectable for unit tests. */
	readonly now?: () => number;
	/** Optional shared limiter that bounds active requests across all devices. */
	readonly requestLimiter?: SyrDeviceRequestLimiter;
}

/**
 * Shared HTTP client for one SYR device.
 *
 * Each instance owns its own request queue. Create one client per configured device so
 * requests to different devices can run independently.
 */
export class SyrDeviceApiClient {
	private readonly baseUrl: URL;
	private readonly timeoutMs: number;
	private readonly minimumRequestIntervalMs: number;
	private readonly fetchImplementation: typeof fetch;
	private readonly wait: (milliseconds: number, signal: AbortSignal) => Promise<void>;
	private readonly now: () => number;
	private readonly requestLimiter: SyrDeviceRequestLimiter | undefined;
	private readonly abortController = new AbortController();
	private queue: Promise<void> = Promise.resolve();

	/**
	 * Creates a client bound to one configured device.
	 *
	 * @param options - Device address, API path, timeout and scheduling dependencies
	 */
	public constructor(options: SyrDeviceApiClientOptions) {
		this.baseUrl = new URL(`http://${options.host}:${SYR_API_PORT}/${options.apiPath}/`);
		this.timeoutMs = options.timeoutMs;
		this.minimumRequestIntervalMs = options.minimumRequestIntervalMs ?? DEFAULT_API_REQUEST_INTERVAL_MS;
		this.fetchImplementation = options.fetchImplementation ?? fetch;
		this.wait = options.wait ?? waitWithAbort;
		this.now = options.now ?? Date.now;
		this.requestLimiter = options.requestLimiter;
	}

	/**
	 * Aborts the active HTTP request and cancels requests waiting for this device client.
	 * Called when the owning adapter begins unloading.
	 */
	public abort(): void {
		this.abortController.abort();
	}

	/**
	 * Reads the aggregate device response and extracts its stable identity.
	 *
	 * Both response conventions are accepted: regular devices return getSRN/getVER,
	 * while the SafeFloor endpoint returns SRN/VER without the get prefix.
	 *
	 * @returns Parsed serial number, firmware version and original response
	 */
	public async getAll(): Promise<SyrDeviceReadResult> {
		return this.executeRequest("get/all", async response => {
			const payload: unknown = await response.json();
			if (!isRecord(payload)) {
				throw new Error("SYR API returned an invalid /get/all response.");
			}

			const rawSerialNumber = payload.getSRN ?? payload.SRN;
			if (typeof rawSerialNumber !== "string" || rawSerialNumber.trim().length === 0) {
				throw new Error("SYR API response does not contain a valid serial number.");
			}

			const rawFirmwareVersion = payload.getVER ?? payload.VER;
			const firmwareVersion =
				typeof rawFirmwareVersion === "string" && rawFirmwareVersion.trim().length > 0
					? rawFirmwareVersion.trim()
					: null;

			return {
				serialNumber: rawSerialNumber.trim(),
				firmwareVersion,
				payload,
			};
		});
	}

	/**
	 * Activates ADM/(2)f when the device provides the optional ADM endpoint.
	 *
	 * Older firmware may require this command before protected values can be read.
	 * Newer firmware can answer with HTTP 404 or NSC, which means ADM is not needed.
	 *
	 * @returns True when ADM was activated, false when the endpoint is not supported
	 */
	public async setAdmMode(): Promise<boolean> {
		return this.executeRequest(
			"set/ADM/(2)f",
			async response => {
				if (response.status === 404) {
					return false;
				}

				const payload: unknown = await response.json();
				if (!isRecord(payload)) {
					throw new Error("SYR API returned an invalid ADM response.");
				}

				const responseKey = Object.keys(payload).find(key => {
					const normalizedKey = key.toLowerCase();
					return normalizedKey === "setadm(2)f" || normalizedKey === "adm(2)f";
				});
				if (!responseKey) {
					throw new Error("SYR API ADM response does not contain the ADM/(2)f status.");
				}

				const status = payload[responseKey];
				if (status === "FACTORY" || status === "OK") {
					return true;
				}
				if (status === "NSC" || status === "ERROR: NSC") {
					return false;
				}

				throw new Error(`SYR API ADM/(2)f request returned unexpected status "${String(status)}".`);
			},
			true,
		);
	}

	/** Sends the device's SLP command to enter sleep mode. */
	public async setSleepMode(): Promise<void> {
		await this.executeRequest("set/SLP", async response => {
			await response.arrayBuffer();
		});
	}

	/**
	 * Executes one HTTP request and consumes its response while holding the per-device queue.
	 *
	 * @param path - Relative API path below the model-specific base path
	 * @param handleResponse - Response parser or consumer
	 * @param allowNotFound - Whether HTTP 404 is passed to the response handler
	 * @returns The parsed response value
	 */
	private async executeRequest<T>(
		path: string,
		handleResponse: (response: Response) => Promise<T>,
		allowNotFound = false,
	): Promise<T> {
		return this.runExclusive(async markRequestStart => {
			const performRequest = async (): Promise<T> => {
				markRequestStart();
				const signal = AbortSignal.any([AbortSignal.timeout(this.timeoutMs), this.abortController.signal]);
				const response = await this.fetchImplementation(new URL(path, this.baseUrl), {
					method: "GET",
					signal,
				});

				if (!response.ok && !(allowNotFound && response.status === 404)) {
					throw new Error(`SYR API request failed with HTTP status ${response.status}.`);
				}

				return handleResponse(response);
			};

			return this.requestLimiter
				? this.requestLimiter.runExclusive(performRequest, this.abortController.signal)
				: performRequest();
		});
	}

	/**
	 * Runs one request exclusively and reserves the configured interval from its start.
	 *
	 * If the HTTP operation takes longer than the interval, the next request may start
	 * immediately after it finishes. Otherwise the remaining interval is awaited.
	 *
	 * @param operation - HTTP operation to execute
	 * @returns The operation result
	 */
	private async runExclusive<T>(operation: (markRequestStart: () => void) => Promise<T>): Promise<T> {
		const previous = this.queue;
		let release!: () => void;
		this.queue = new Promise<void>(resolve => {
			release = resolve;
		});

		await previous;
		let startedAt: number | undefined;
		const markRequestStart = (): void => {
			startedAt ??= this.now();
		};

		try {
			return await operation(markRequestStart);
		} finally {
			const remaining = startedAt === undefined ? 0 : this.minimumRequestIntervalMs - (this.now() - startedAt);
			try {
				if (remaining > 0) {
					await this.wait(remaining, this.abortController.signal);
				}
			} finally {
				release();
			}
		}
	}
}

/**
 * Checks whether a parsed JSON value is a non-array object.
 *
 * @param value - Value to check
 * @returns True when the value is an object
 */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Waits for a delay and rejects promptly when the owning client is aborted.
 *
 * @param milliseconds - Delay in milliseconds.
 * @param signal - Client shutdown signal.
 * @returns Resolves after the delay or rejects on abort.
 */
function waitWithAbort(milliseconds: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) {
			reject(getAbortError(signal));
			return;
		}

		const timerRef: { current?: ReturnType<typeof setTimeout> } = {};
		const onAbort = (): void => {
			if (timerRef.current !== undefined) {
				clearTimeout(timerRef.current);
				timerRef.current = undefined;
			}
			signal.removeEventListener("abort", onAbort);
			reject(getAbortError(signal));
		};

		timerRef.current = setTimeout(() => {
			timerRef.current = undefined;
			signal.removeEventListener("abort", onAbort);
			resolve();
		}, milliseconds);
		signal.addEventListener("abort", onAbort, { once: true });
	});
}

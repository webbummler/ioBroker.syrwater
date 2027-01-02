import { SYR_API_PORT } from "./deviceCapabilities";

/** Parsed identity and original payload returned by the SYR bulk-read endpoint. */
export interface SyrBulkReadResult {
	/** Serial number reported by the device in getSRN. */
	readonly serialNumber: string;
	/** Firmware version reported by the device in getVER, when present. */
	readonly firmwareVersion: string | null;
	/** Original response payload. Callers must not log it because it may contain sensitive fields. */
	readonly payload: Readonly<Record<string, unknown>>;
}

/** Options required to create one API client for one physical SYR device. */
export interface SyrDeviceApiClientOptions {
	/** Device IPv4 or IPv6 address. */
	readonly ip: string;
	/** API path segment from the selected model profile. */
	readonly apiPath: string;
	/** HTTP timeout in milliseconds. */
	readonly timeoutMs: number;
	/** Minimum interval between request start times, in milliseconds. */
	readonly minimumRequestIntervalMs?: number;
	/** HTTP implementation, injectable for unit tests. */
	readonly fetchImplementation?: typeof fetch;
	/** Delay implementation, normally backed by the adapter's timer API. */
	readonly wait?: (milliseconds: number) => Promise<void>;
	/** Monotonic time source, injectable for unit tests. */
	readonly now?: () => number;
}

/**
 * Shared HTTP client for one SYR device.
 *
 * Each instance owns its own request queue. Create one client per configured device so
 * requests to different devices can run independently.
 */
export class SyrDeviceApiClient {
	private readonly url: URL;
	private readonly timeoutMs: number;
	private readonly minimumRequestIntervalMs: number;
	private readonly fetchImplementation: typeof fetch;
	private readonly wait: (milliseconds: number) => Promise<void>;
	private readonly now: () => number;
	private queue: Promise<void> = Promise.resolve();

	/**
	 * Creates a client bound to one configured device.
	 *
	 * @param options - Device address, API path, timeout and scheduling dependencies
	 */
	public constructor(options: SyrDeviceApiClientOptions) {
		const host = options.ip.includes(":") ? `[${options.ip}]` : options.ip;
		this.url = new URL(`http://${host}:${SYR_API_PORT}/${options.apiPath}/get/all`);
		this.timeoutMs = options.timeoutMs;
		this.minimumRequestIntervalMs = options.minimumRequestIntervalMs ?? 2_000;
		this.fetchImplementation = options.fetchImplementation ?? fetch;
		this.wait =
			options.wait ??
			((milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds)));
		this.now = options.now ?? Date.now;
	}

	/**
	 * Reads the aggregate device response and extracts its stable identity.
	 *
	 * @returns Parsed serial number, firmware version and original response
	 */
	public async getAll(): Promise<SyrBulkReadResult> {
		return this.runExclusive(async () => {
			const response = await this.fetchImplementation(this.url, {
				method: "GET",
				signal: AbortSignal.timeout(this.timeoutMs),
			});

			if (!response.ok) {
				throw new Error(`SYR API request failed with HTTP status ${response.status}.`);
			}

			const payload: unknown = await response.json();
			if (!isRecord(payload)) {
				throw new Error("SYR API returned an invalid bulk-read response.");
			}

			const serialNumber = payload.getSRN;
			if (typeof serialNumber !== "string" || serialNumber.trim().length === 0) {
				throw new Error("SYR API response does not contain a valid getSRN value.");
			}

			const firmwareVersion =
				typeof payload.getVER === "string" && payload.getVER.trim().length > 0
					? payload.getVER.trim()
					: null;

			return {
				serialNumber: serialNumber.trim(),
				firmwareVersion,
				payload,
			};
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
	private async runExclusive<T>(operation: () => Promise<T>): Promise<T> {
		const previous = this.queue;
		let release!: () => void;
		this.queue = new Promise<void>(resolve => {
			release = resolve;
		});

		await previous;
		const startedAt = this.now();

		try {
			return await operation();
		} finally {
			const remaining = this.minimumRequestIntervalMs - (this.now() - startedAt);
			try {
				if (remaining > 0) {
					await this.wait(remaining);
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

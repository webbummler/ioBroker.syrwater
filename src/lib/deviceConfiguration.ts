import { isSyrDeviceModelId, type SyrDeviceModelId } from "./deviceCapabilities";
import { isValidDeviceHost, isValidNumber, SYR_DEVICE_HOST_REGEX } from "./utils";

export { SYR_DEVICE_HOST_REGEX };

/** Maximum number of configured SYR devices. */
export const MAX_SYR_DEVICES = 84;
/** Maximum active HTTP requests, preventing an unbounded burst during initial polling of up to 84 devices. */
export const MAX_CONCURRENT_API_REQUESTS = 12;

/** Default minimum time between API request starts for one device, in seconds. */
export const DEFAULT_API_REQUEST_INTERVAL_SECONDS = 2;
/** Default minimum time between API request starts for one device, in milliseconds. */
export const DEFAULT_API_REQUEST_INTERVAL_MS = DEFAULT_API_REQUEST_INTERVAL_SECONDS * 1_000;
/** Minimum configurable API request interval in seconds. */
export const MIN_API_REQUEST_INTERVAL_SECONDS = 1;
/** Maximum configurable API request interval in seconds. */
export const MAX_API_REQUEST_INTERVAL_SECONDS = 60;

/** Minimum allowed HTTP timeout in seconds. */
export const MIN_API_TIMEOUT_SECONDS = 1;
/** Maximum allowed HTTP timeout in seconds. */
export const MAX_API_TIMEOUT_SECONDS = 60;
/** Minimum allowed polling interval in seconds. */
export const MIN_POLL_INTERVAL_SECONDS = 10;
/** Maximum allowed polling interval in seconds. */
export const MAX_POLL_INTERVAL_SECONDS = 86_400;

/** One manually configured SYR device. */
export interface SyrConfiguredDevice {
	/** Optional display name chosen by the user. */
	readonly name?: string;
	/** IPv4 address or hostname of the device. */
	readonly host: string;
	/** Selected device model profile. */
	readonly model: SyrDeviceModelId;
	/** Minimum time between API request starts for this device, in seconds. */
	readonly minimumRequestInterval?: number;
	/** Keep a sleep-capable device online instead of sending it to sleep after polling. */
	readonly keepOnline?: boolean;
}

/** Runtime configuration used by the adapter. */
export interface SyrAdapterConfig {
	/** Configured SYR devices. */
	readonly devices: readonly SyrConfiguredDevice[];
	/** HTTP request timeout in seconds. */
	readonly apiTimeout: number;
	/** Delay between completed polling cycles in seconds. */
	readonly pollInterval: number;
}

/**
 * Validates untrusted adapter configuration before any network request is started.
 *
 * @param value - Native adapter configuration
 * @returns Human-readable validation errors; an empty array means the configuration is valid
 */
export function validateSyrAdapterConfig(value: unknown): string[] {
	if (!isRecord(value)) {
		return ["Adapter configuration is missing or invalid."];
	}

	const errors: string[] = [];
	const devices = value.devices;

	if (!Array.isArray(devices)) {
		errors.push("The devices setting must be an array.");
	} else {
		if (devices.length > MAX_SYR_DEVICES) {
			errors.push(`A maximum of ${MAX_SYR_DEVICES} SYR devices can be configured.`);
		}
		const configuredHosts = new Set<string>();

		devices.forEach((device: unknown, index: number) => {
			if (!isRecord(device)) {
				errors.push(`Device entry ${index + 1} is invalid.`);
				return;
			}

			const host = typeof device.host === "string" ? device.host.trim() : "";
			if (!isValidDeviceHost(host)) {
				errors.push(`Device entry ${index + 1}: a valid IPv4 address or hostname is required.`);
			} else {
				const normalizedHost = host.toLowerCase();
				if (configuredHosts.has(normalizedHost)) {
					errors.push(`Device entry ${index + 1}: host ${host} is configured more than once.`);
				}
				configuredHosts.add(normalizedHost);
			}

			if (!isSyrDeviceModelId(device.model)) {
				errors.push(`Device entry ${index + 1}: select a supported SYR model.`);
			}

			if (device.name !== undefined && typeof device.name !== "string") {
				errors.push(`Device entry ${index + 1}: name must be text.`);
			}

			if (
				device.minimumRequestInterval !== undefined &&
				!isValidNumber(device.minimumRequestInterval, {
					integer: true,
					min: MIN_API_REQUEST_INTERVAL_SECONDS,
					max: MAX_API_REQUEST_INTERVAL_SECONDS,
				})
			) {
				errors.push(
					`Device entry ${index + 1}: minimum API request interval must be an integer between ${MIN_API_REQUEST_INTERVAL_SECONDS} and ${MAX_API_REQUEST_INTERVAL_SECONDS} seconds.`,
				);
			}

			if (device.keepOnline !== undefined && typeof device.keepOnline !== "boolean") {
				errors.push(`Device entry ${index + 1}: keep online must be a boolean value.`);
			}
		});
	}

	if (
		!isValidNumber(value.apiTimeout, {
			integer: true,
			min: MIN_API_TIMEOUT_SECONDS,
			max: MAX_API_TIMEOUT_SECONDS,
		})
	) {
		errors.push(
			`HTTP timeout must be an integer between ${MIN_API_TIMEOUT_SECONDS} and ${MAX_API_TIMEOUT_SECONDS} seconds.`,
		);
	}

	if (
		!isValidNumber(value.pollInterval, {
			integer: true,
			min: MIN_POLL_INTERVAL_SECONDS,
			max: MAX_POLL_INTERVAL_SECONDS,
		})
	) {
		errors.push(
			`Polling interval must be an integer between ${MIN_POLL_INTERVAL_SECONDS} and ${MAX_POLL_INTERVAL_SECONDS} seconds.`,
		);
	}

	return errors;
}

/**
 * Checks whether a value is a non-array object.
 *
 * @param value - Value to check
 * @returns True for a plain object-like value
 */
function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

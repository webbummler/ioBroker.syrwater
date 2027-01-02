import { isSyrDeviceModelId, type SyrDeviceModelId } from "./deviceCapabilities";

/** Default minimum time between API request starts for one device, in seconds. */
export const DEFAULT_API_REQUEST_INTERVAL_SECONDS = 2;
/** Default minimum time between API request starts for one device, in milliseconds. */
export const DEFAULT_API_REQUEST_INTERVAL_MS = DEFAULT_API_REQUEST_INTERVAL_SECONDS * 1_000;
/** Minimum configurable API request interval in seconds. */
export const MIN_API_REQUEST_INTERVAL_SECONDS = 1;
/** Maximum configurable API request interval in seconds. */
export const MAX_API_REQUEST_INTERVAL_SECONDS = 60;

/** Regular expression for the IPv4 address or hostname format accepted by Admin. */
export const SYR_DEVICE_HOST_REGEX = /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/;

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
	readonly name: string;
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
		const configuredHosts = new Set<string>();

		devices.forEach((device: unknown, index: number) => {
			if (!isRecord(device)) {
				errors.push(`Device entry ${index + 1} is invalid.`);
				return;
			}

			const host = typeof device.host === "string" ? device.host.trim() : "";
			if (!host || !SYR_DEVICE_HOST_REGEX.test(host)) {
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
				!isIntegerInRange(
					device.minimumRequestInterval,
					MIN_API_REQUEST_INTERVAL_SECONDS,
					MAX_API_REQUEST_INTERVAL_SECONDS,
				)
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

	if (!isIntegerInRange(value.apiTimeout, MIN_API_TIMEOUT_SECONDS, MAX_API_TIMEOUT_SECONDS)) {
		errors.push(
			`HTTP timeout must be an integer between ${MIN_API_TIMEOUT_SECONDS} and ${MAX_API_TIMEOUT_SECONDS} seconds.`,
		);
	}

	if (!isIntegerInRange(value.pollInterval, MIN_POLL_INTERVAL_SECONDS, MAX_POLL_INTERVAL_SECONDS)) {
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

/**
 * Checks whether a number is an integer inside an inclusive range.
 *
 * @param value - Value to check
 * @param min - Inclusive minimum
 * @param max - Inclusive maximum
 * @returns True when the value is valid
 */
function isIntegerInRange(value: unknown, min: number, max: number): value is number {
	return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

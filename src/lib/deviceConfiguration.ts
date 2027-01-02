import { isIP } from "node:net";
import { isSyrDeviceModelId, type SyrDeviceModelId } from "./deviceCapabilities";

/** Default minimum time reserved by each device API mutex between request starts. */
export const DEFAULT_API_REQUEST_INTERVAL_MS = 2_000;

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
	/** IPv4 or IPv6 address of the device. */
	readonly ip: string;
	/** Selected device model profile. */
	readonly model: SyrDeviceModelId;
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
		const configuredIps = new Set<string>();

		devices.forEach((device: unknown, index: number) => {
			if (!isRecord(device)) {
				errors.push(`Device entry ${index + 1} is invalid.`);
				return;
			}

			const ip = typeof device.ip === "string" ? device.ip.trim() : "";
			if (!ip || isIP(ip) === 0) {
				errors.push(`Device entry ${index + 1}: a valid IPv4 or IPv6 address is required.`);
			} else {
				const normalizedIp = ip.toLowerCase();
				if (configuredIps.has(normalizedIp)) {
					errors.push(`Device entry ${index + 1}: IP address ${ip} is configured more than once.`);
				}
				configuredIps.add(normalizedIp);
			}

			if (!isSyrDeviceModelId(device.model)) {
				errors.push(`Device entry ${index + 1}: select a supported SYR model.`);
			}

			if (device.name !== undefined && typeof device.name !== "string") {
				errors.push(`Device entry ${index + 1}: name must be text.`);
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

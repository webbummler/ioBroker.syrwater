/**
 * Returns a standard Error for an aborted operation.
 *
 * Non-Error abort reasons are deliberately normalized so Promise rejections remain predictable.
 *
 * @param signal - Aborted operation signal.
 * @returns The original Error reason or a standard AbortError.
 */
export function getAbortError(signal: AbortSignal): Error {
	if (signal.reason instanceof Error) {
		return signal.reason;
	}
	const error = new Error("The operation was aborted.");
	error.name = "AbortError";
	return error;
}

/** Options for validating a finite number. */
export interface NumberValidationOptions {
	/** Inclusive lower bound. */
	min?: number;
	/** Inclusive upper bound. */
	max?: number;
	/** Require an integer instead of allowing fractional values. */
	integer?: boolean;
}

/**
 * Checks whether a value is a finite number and optionally applies bounds or an integer constraint.
 *
 * The default accepts both integers and fractional numbers, but rejects NaN and positive or negative
 * Infinity. Bounds are inclusive.
 *
 * @param value - Value to validate.
 * @param options - Optional numeric constraints.
 * @returns Whether the value satisfies all numeric constraints.
 */
export function isValidNumber(value: number, options?: NumberValidationOptions): boolean;
export function isValidNumber(value: unknown, options?: NumberValidationOptions): value is number;
export function isValidNumber(value: unknown, options: NumberValidationOptions = {}): boolean {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		return false;
	}
	if (options.integer && !Number.isInteger(value)) {
		return false;
	}
	if (options.min !== undefined && value < options.min) {
		return false;
	}
	if (options.max !== undefined && value > options.max) {
		return false;
	}
	return true;
}

/**
 * Regular expression for a SYR device IPv4 address or hostname.
 *
 * The TCP port is deliberately not part of the configured host because SYR uses
 * the fixed local API port 5333.
 */
export const SYR_DEVICE_HOST_REGEX = /^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/;

/**
 * Checks whether a value matches the host format accepted by the SYR adapter.
 *
 * Port numbers, URL schemes, credentials, paths and query strings are rejected.
 *
 * @param value - Untrusted configured host value.
 * @returns Whether the value is a valid host string for a SYR device.
 */
export function isValidDeviceHost(value: unknown): value is string {
	return typeof value === "string" && SYR_DEVICE_HOST_REGEX.test(value);
}

/**
 * Sanitizes untrusted data before writing it to the adapter log.
 *
 * Escapes control characters that could otherwise inject or manipulate
 * log entries. Limits the output length to prevent excessive log data.
 *
 * Based on:
 * - OWASP Logging Cheat Sheet:
 *   https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
 * - CWE-117:
 *   https://cwe.mitre.org/data/definitions/117.html
 *
 * @param value - Untrusted input to sanitize
 * @param maxLength - Maximum output length (default: 500)
 * @returns Sanitized, length-limited string
 */
export function sanitizeLogMessage(value: string, maxLength = 500): string {
	// eslint-disable-next-line no-control-regex -- Intentionally matches control characters to prevent CWE-117 log injection.
	const sanitized = value.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g, " ");

	const chars = Array.from(sanitized);
	return chars.length > maxLength ? `${chars.slice(0, maxLength).join("")}…` : sanitized;
}
